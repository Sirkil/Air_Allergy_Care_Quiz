# Air and Allergy Care for Pharmacists

Open `index.html` to try the quiz locally. It works without a build step. A configured `SUBMISSION_URL` sends results to the sheet even when the quiz is opened locally. For preview only, set it to an empty string.

## If the quiz shows Retry after deployment

Keep the results page open. Refreshing clears the pending attempt.

1. Open the [submission spreadsheet](https://docs.google.com/spreadsheets/d/1pbfklhiHhYuICLRITd3RSTxVuXnEWU585GtSHpOeQiY/edit) and select **Extensions → Apps Script**. Use the same script project that owns your deployment.
2. In the function dropdown select **setupQuizSheet** and click **Run**. Approve access if prompted. Wait for **Execution completed**. Deploying alone does not run this function. It saves the spreadsheet ID in the project's [script properties](https://developers.google.com/apps-script/guides/properties), which the existing deployment reads on each submission.
3. Return to the open result and click **Retry**. Confirm **Result saved.** and check column R in the Submissions tab. Running setup alone needs no new deployment or URL change.

If the retry fails again, check **Executions** in the Apps Script project. Open the most recent **doPost** entry and inspect its logs, even if its status says completed. The script catches spreadsheet errors and returns a failure response.

## Connect Google Sheets

1. Open the [submission spreadsheet](https://docs.google.com/spreadsheets/d/1pbfklhiHhYuICLRITd3RSTxVuXnEWU585GtSHpOeQiY/edit) and select **Extensions → Apps Script**.
2. Paste the entire contents of `Code.gs` into the script editor and save.
3. Select **setupQuizSheet** and click **Run** once. Authorize the script with the spreadsheet owner's account. This binds the web app to the spreadsheet and checks the Submissions tab. Running it again preserves matching rows.
4. Select **Deploy → New deployment → Web app**. Execute as **Me**. If participants need to submit without signing into Google, select **Anyone** for web app access. Keep the spreadsheet private. See [Google's web app deployment guide](https://developers.google.com/apps-script/guides/web#deploy_a_script_as_a_web_app).
5. Copy the web app URL ending in **/exec**. In `config.js`, paste it between the quotes on the `SUBMISSION_URL` line and save.

```js
const SUBMISSION_URL = 'https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec';
```

6. Publish `index.html`, `styles.css`, `config.js`, `questions.js`, `quiz.js` and the complete `assets/` folder together on a static host. Keep the Apps Script, setup guide, tests and design previews off the public site. The packaged Opella fonts were converted from the locally installed files. Confirm web use is covered before publishing.
7. Test the hosted quiz in a signed-out browser with a test name and email. Confirm the final page says **Result saved.** and check that one new row appears with the same total in column R. A retry reuses the attempt ID stored in a note on the timestamp cell. Stay on the results page until saving succeeds.

## Quiz behavior

- The Start button enables when the name is nonblank and the email has a valid address format.
- Each question has 20 seconds. One tap locks the answer and briefly highlights the correct option before advancing.
- A correct answer earns 10 plus the seconds left on the countdown, rounded up. An incorrect answer or timeout earns zero. Seven questions allow a maximum of 210.
- The sheet stores the server receipt time, name, email, each selected letter or “Timed out”, the points per question and the total. The new spreadsheet uses Cairo time. Its 18 headers run from `TImestamp` to `Total score`.
- The script recalculates scores from the answer letters and remaining seconds. Timing is reported by the participant's browser and the quiz carries the answer key, so the result isn't independently proctored.
- If the quiz content changes, keep `questions.js` and the `KEY` in `Code.gs` in sync and update the deployment.

## Local checks

Run `node tests/sheet.cjs` to check the script against a simulated sheet. With Playwright and Chrome available, `node tests/quiz.cjs` checks the quiz in Chrome using a simulated clock and submission endpoint. These tests never require Google access.
