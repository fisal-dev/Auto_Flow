// Sends AutoFlow's emails from the Gmail account that owns this script, with the pictures inside the email.
// Set up once at script.google.com:
//   1. New project, paste this file, save.
//   2. Choose the function "setup", press Run and allow it. The log shows a secret.
//   3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
//   4. On Render, set GMAIL_SCRIPT_URL to the web app address and GMAIL_SCRIPT_SECRET to the secret.

function setup() {
  const store = PropertiesService.getScriptProperties();
  if (!store.getProperty('SECRET')) store.setProperty('SECRET', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  console.log('Secret: ' + store.getProperty('SECRET'));
  console.log('Emails left today: ' + MailApp.getRemainingDailyQuota());
}

function doPost(e) {
  try {
    const mail = JSON.parse(e.postData.contents);
    const secret = PropertiesService.getScriptProperties().getProperty('SECRET');
    if (!secret || mail.secret !== secret) return answer({ ok: false, error: 'wrong secret' });
    const inlineImages = {};
    Object.keys(mail.images || {}).forEach((name) => {
      inlineImages[name] = Utilities.newBlob(Utilities.base64Decode(mail.images[name]), 'image/png', name + '.png');
    });
    MailApp.sendEmail({ to: mail.to, subject: mail.subject, body: mail.text, htmlBody: mail.html, name: 'AutoFlow', inlineImages });
    return answer({ ok: true });
  } catch (err) {
    return answer({ ok: false, error: String(err.message || err) });
  }
}

function answer(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}
