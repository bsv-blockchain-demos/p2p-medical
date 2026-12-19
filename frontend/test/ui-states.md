# Demo interface checks

Use synthetic names and files only. The [local setup](../../README.md) explains how to run the app and tests. The walkthrough is available without a wallet. Run the interactive flow with two disposable wallet identities on the same network. Repeat with the other network using simulated payments.

## Regression coverage

| Area | States and expected behaviour |
| --- | --- |
| Home | Open and close setup, step through the preview and switch theme. The page checks network availability. Preview works offline and needs no account or signature. Closing it returns focus to its trigger. An unknown URL offers a way home. |
| Connection | Discovery, wallet unlock, network check, signature and profile retrieval have separate progress messages. Cancel ignores late approval. Testnet is the initial choice. Mainnet requires a deliberate selection and shows a real BSV warning. The selected network must match the wallet. A disabled network cannot be used. An unavailable profile service does not open registration. |
| Registration and profile | Both roles require consent. Editing the name or changing role clears consent. A cancelled reset returns focus to the profile button. Confirmed reset clears the profile and keeps previously sent shares. |
| Sharing | Search lists other registered doctors and shows the full key. A recipient, valid sample, storage selection and confirmation are required. New selections clear confirmation. One saved receipt describes one attempt. A lost response can be retried without creating a second share. |
| External actions | A saved share remains available when a notification or proof fails. A proof requires explicit consent. Check the selected network on the proof and receipt. External storage payments show the provider, network and amount, with Cancel focused. Dismissal or leaving the page declines the payment. A pending proof offers a status check. A confirmed or conflicting proof shows the transaction reference without offering another payment. |
| Inbox and audit | Loading, empty, unavailable, filtered and expired records have distinct states. Failed refreshes keep existing rows. A retry after a failed page uses the same cursor. Missing names fall back to wallet keys. Back returns to the previous results. |
| Viewer | Only recipients can decrypt. Expired shares keep details and history. A failed view report is visible and retryable. A successful report updates the badge. Hiding the preview or signing out revokes its object URL. |
| Session | The app warns before expiry. Expiry signs the user out and clears private screens. Changing identity or network requires fresh authentication. Network selection persists through logout and resets when the tab reloads. Check that an identical public key sees independent directories and inboxes on each network. |

[Interface state tests](states.test.ts) cover isolated UI states. [Two-role UI tests](demo.test.ts) exercise registration, consent, sharing, reset, view reporting and logout with MongoDB. [Sharing tests](sharing.test.ts) cover wallet signatures, file checks, provider selection, encryption and interrupted requests. External services are simulated.

## Browser checks

- Test at 320, 375, 768, 1024 and 1366 CSS pixels in both themes. Check long names, public keys, transaction references and the compact navigation. Enlarge the text and check that rows and actions remain reachable.
- Use Tab and Shift+Tab through both roles. Check the skip link, focus visibility, file chooser, recipient search, consent, filters, pagination and retry buttons. Escape should close a dialog or profile menu and return focus.
- With reduced motion enabled, confirm that progress remains understandable without animation. With a screen reader, check announcements for search results, errors, receipt, report status and session expiry.
- Check the sample PNG, PDF download fallback, invalid formats, empty and oversized files, blocked clipboard access and a browser with storage disabled. Keep a failed delivery distinct from an unsuccessful optional action.
- Use disposable fixtures for outages, wallet denials and proof responses. Avoid live transactions or external uploads during interface testing.
