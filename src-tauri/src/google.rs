use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::time::{Duration, Instant};
use tiny_http::{Header, Method, Response, Server};
use url::Url;

const CLIENT_ID: &str = match option_env!("GOOGLE_DESKTOP_CLIENT_ID") {
    Some(value) => value,
    None => "",
};

#[tauri::command]
pub fn google_sign_in_configured() -> bool {
    !CLIENT_ID.is_empty()
}

#[tauri::command]
pub async fn google_sign_in() -> Result<String, &'static str> {
    tauri::async_runtime::spawn_blocking(sign_in)
        .await
        .map_err(|_| "Could not start Google sign-in.")?
}

fn sign_in() -> Result<String, &'static str> {
    if !google_sign_in_configured() {
        return Err("Configure Google desktop sign-in first.");
    }

    let server =
        Server::http("127.0.0.1:0").map_err(|_| "Could not start the sign-in listener.")?;

    let redirect = format!("http://{}/callback", server.server_addr());
    let state = random_token()?;
    let verifier = random_token()?;
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));

    let mut authorize = Url::parse("https://accounts.google.com/o/oauth2/v2/auth").unwrap();
    authorize.query_pairs_mut().extend_pairs([
        ("client_id", CLIENT_ID),
        ("redirect_uri", &redirect),
        ("response_type", "code"),
        ("scope", "openid email profile"),
        ("prompt", "select_account"),
        ("state", &state),
        ("code_challenge", &challenge),
        ("code_challenge_method", "S256"),
    ]);

    open::that_detached(authorize.as_str()).map_err(|_| "Could not open your browser.")?;

    let code = receive_code(server, &redirect, &state)?;

    let mut form = vec![
        ("client_id", CLIENT_ID),
        ("code", &code),
        ("code_verifier", &verifier),
        ("grant_type", "authorization_code"),
        ("redirect_uri", &redirect),
    ];
    if let Some(secret) = option_env!("GOOGLE_DESKTOP_CLIENT_SECRET").filter(|s| !s.is_empty()) {
        form.push(("client_secret", secret));
    }

    #[derive(Deserialize)]
    struct GoogleToken {
        id_token: String,
    }

    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(15)))
        .max_redirects(0)
        .build()
        .into();
    agent
        .post("https://oauth2.googleapis.com/token")
        .send_form(form)
        .and_then(|mut response| response.body_mut().read_json::<GoogleToken>())
        .map(|token| token.id_token)
        .map_err(|_| "Google could not verify the sign-in.")
}

fn random_token() -> Result<String, &'static str> {
    let mut bytes = [0; 32];

    getrandom::fill(&mut bytes).map_err(|_| "Could not start secure sign-in.")?;

    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

fn receive_code(server: Server, redirect: &str, state: &str) -> Result<String, &'static str> {
    let deadline = Instant::now() + Duration::from_secs(120);
    let origin = redirect.trim_end_matches("/callback");

    while let Some(request) = server
        .recv_timeout(deadline.saturating_duration_since(Instant::now()))
        .map_err(|_| "Could not read the sign-in response.")?
    {
        let callback = format!("{origin}{}", request.url());

        let result = if request.method() == &Method::Get {
            callback_code(&callback, redirect, state)
        } else {
            None
        };
        let (status, message) = match &result {
            Some(Ok(_)) => (200, "Return to Kournal to finish signing in."),
            Some(Err(_)) => (200, "Sign-in was canceled. You can try again in Kournal."),
            None => (404, "No matching sign-in request."),
        };

        let _ = request.respond(
            Response::from_string(message)
                .with_status_code(status)
                .with_header(Header::from_bytes("Cache-Control", "no-store").unwrap()),
        );

        if let Some(result) = result {
            return result;
        }

        if Instant::now() >= deadline {
            break;
        }
    }
    Err("Google sign-in timed out. Try again.")
}

fn callback_code(
    callback: &str,
    redirect: &str,
    expected_state: &str,
) -> Option<Result<String, &'static str>> {
    let mut url = Url::parse(callback).ok()?;

    let mut state = None;
    let mut code = None;
    let mut denied = false;
    for (key, value) in url.query_pairs() {
        match key.as_ref() {
            "state" if state.is_none() => state = Some(value),
            "code" if code.is_none() => code = Some(value),
            "state" | "code" => return None,
            "error" => denied = true,
            _ => (),
        }
    }

    if state.as_deref() != Some(expected_state) {
        return None;
    }

    let code = code.map(|value| value.into_owned());
    url.set_query(None);

    if url.as_str() != redirect {
        return None;
    }
    if denied {
        return Some(Err("Google sign-in was canceled."));
    }
    code.filter(|value| !value.is_empty()).map(Ok)
}

#[cfg(test)]
mod tests {
    use super::callback_code;

    #[test]
    fn matches_the_callback_path_and_state() {
        let redirect = "http://127.0.0.1:1234/callback";

        let valid = callback_code(
            &format!("{redirect}?state=nonce&code=a%2Bb"),
            redirect,
            "nonce",
        );
        let canceled = callback_code(
            &format!("{redirect}?state=nonce&error=access_denied"),
            redirect,
            "nonce",
        );
        let wrong_state =
            callback_code(&format!("{redirect}?state=other&code=a"), redirect, "nonce");
        let repeated_state = callback_code(
            &format!("{redirect}?state=other&state=nonce&code=a"),
            redirect,
            "nonce",
        );
        let wrong_path = callback_code(
            "http://127.0.0.1:1234/?state=nonce&code=a",
            redirect,
            "nonce",
        );

        assert_eq!(valid, Some(Ok("a+b".to_owned())));
        assert_eq!(canceled, Some(Err("Google sign-in was canceled.")));
        assert_eq!(wrong_state, None);
        assert_eq!(repeated_state, None);
        assert_eq!(wrong_path, None);
    }
}
