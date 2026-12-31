# Safe Exam Browser staging setup

Online exams are the default entry point. Exam Operations and exam registration reveal offline test centre links on request. Existing offline admissions continue through their centre allocation and admit-card flow.

## Prepare approved client configurations

1. Install Safe Exam Browser using the official installers on each supported Windows, macOS and iOS or iPadOS build. Record the client build and OS version tested.
2. In the official SEB configuration tool, set the Start URL to the staging live exam conduct page. For example, use `https://<staging-host>/exams/<exam-id>/sessions/<session-id>/conduct`. Include the sign-in and return flow in the URL rules. Use the same HTTPS origin for Next.js and browser-facing API requests.
3. Configure kiosk restrictions, app switching, navigation, clipboard, printing, and the administrator-managed quit procedure in the SEB tool. Allow the app origin and only the approved identity, media or accessibility endpoints required by your exam. Test camera permissions if the exam requires a camera.
4. Enable Browser Exam Key support, save the official `.seb` file, and copy the Browser Exam Key from that exact configuration and client build. Add a course-specific entry for each approved key in **Admin → Exam Security → SEB Configs**. New SEB builds or changed configurations can require new keys. Centre-specific entries are excluded from the online policy.
5. Set `SEB_PUBLIC_ORIGIN=https://<staging-host>` and `LIVE_EXAM_REQUIRE_SEB=true` on the staging API. For approved modern Apple WKWebView builds, also set `SEB_ALLOW_PAGE_PROOF=true`. Header-capable clients send the request-bound hash. The Apple JavaScript integration sends the proof for the exact conduct or attempt page and requires a real page load for the protected flow.
6. Distribute the approved `.seb` file through your exam invitation or controlled file distribution. Keep the accepted key in the operator configuration. Smoke-test sign-in, rejected standard-browser access, wrong-config rejection, valid start, autosave, reconnect, submit and result receipt on each approved client.

The live gate covers start, paper access, autosave and submit. The legacy proctoring start checks the request hash when its own SEB switch is enabled. The separate admissions and test-centre runtime needs its own deployment validation. SEB restricts activity on the exam device. Candidate identity checks and invigilation still matter for external devices and other off-device activity.

## Isolated Windows HTTPS fixture

From the workspace, run `./load-tests/run-local-stage.ps1 -SebHttps` against the disposable PostgreSQL data directory and Redis fixture. This creates an HTTPS certificate with the loopback IP as its SAN and verifies TLS using that exact certificate. The default smoke test uses a synthetic key. Its results are saved to `.local-exam-staging/seb-https-smoke-results.json`.

The HTTPS smoke test returned 403 for missing and wrong proof. The approved synthetic proof returned 200 for start, autosave and submit. PostgreSQL reconciled one start, one saved draft, one submission and one grade row. This result covers HTTPS and server enforcement. Record official client results separately.

For an actual client run, use the official Windows SEB Config Tool with the Start URL `https://127.0.0.1:55443/seb-pilot`. The Windows 3.10.3 Config Tool labels its embedded TLS certificate and pinning controls as Mac options. The Windows test user needs an approved trust setup for `.local-exam-staging/seb-pilot-tls.cer`. A dedicated staging hostname with a certificate that the devices already trust also works when the files are exported with that hostname. Verify that the standard browser can load the pilot page over HTTPS before testing SEB rejection.

Save approved and wrong-key `.seb` files using the official tool. Register only the approved key in `.local-exam-staging/seb-pilot-keys.json` as a JSON array. Launch a fresh fixture with `./load-tests/run-local-stage.ps1 -SebHttps -PilotMinutes 15`. Run the normal browser and wrong-file checks before the approved file. The approved flow consumes the fixture's synthetic attempt. The fixture tests the exam API through a dedicated pilot page. A deployable staging build should also exercise the candidate-facing frontend and login with the official clients.

## macOS and iPad device access

| Required | macOS | iPad |
| --- | --- | --- |
| Device | Dedicated physical Mac with a supported macOS version, a test login, and the official SEB app. Share the OS and SEB build numbers. | Dedicated physical iPad with a supported iPadOS version and the official App Store SEB app. Share the model, iPadOS version and SEB build number. |
| Control | Provide an authorized remote session for setup and a person at the device who can launch and quit the assessment locally if the remote session stops. | Provide a person at the device who can open the approved and wrong `.seb` files in SEB, respond to prompts, and interact with the exam. Use an external observer or a second device to record evidence when assessment mode blocks in-device capture. |
| Connectivity | Use a staging HTTPS hostname reachable from the Mac over the staging network or approved VPN. The Mac must trust the certificate and reach the frontend, same-origin API, and any allowed identity or media origin. | Same requirement from the iPad. Verify Safari can reach staging on the actual pilot Wi-Fi or VPN before opening SEB. The Windows loopback fixture is reachable only from its Windows host. |
| Accounts and files | Temporary staging admin access for config registration, one synthetic student per scenario, the two official `.seb` files, and an operator-held quit procedure. | Use the same staging access model. Deliver files through an approved link or device management workflow that the operator can open in SEB. |

Keep assessment mode enabled during the pilot. Set an operator-held SEB quit password for iPadOS. SEB requires it to activate iPad assessment mode, which blocks screenshots and FaceTime on the test device. Record the device and build, missing-proof rejection, wrong-config rejection, approved start, autosave, submit receipt and database reconciliation for each platform.

[Official installers](https://safeexambrowser.org/download_en.html) · [Browser Exam Key integration](https://www.safeexambrowser.org/developer/seb-integration.html) · [Apple WebView integration](https://www.safeexambrowser.org/developer/seb-config-key.html)
