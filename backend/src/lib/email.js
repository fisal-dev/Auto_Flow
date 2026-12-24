// The look of every AutoFlow email. Tables and inline styles, because mail apps ignore most other CSS.
const site = () => (process.env.FRONTEND_URL || '').replace(/\/+$/, '');
// A public copy of the pictures. mail.js packs them inside the email where the sender allows it.
// The address names one commit: if a picture changes, put the new commit here and copy the file to email-images.
const PICTURES = 'https://cdn.jsdelivr.net/gh/fisal-dev/auto_flow@27782a0/frontend/public';
const rupees = (paise) => `₹${(paise / 100).toLocaleString('en-IN')}`;
const when = (date) => date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const plate = (value) => value.replace(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/, '$1 $2 $3 $4').replace('  ', ' ');
// Names, reasons and services are typed by people, so nothing goes into the page unescaped.
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const FONT = "font-family:Archivo,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const INK = '#f4f5f7';
const DIM = '#a6abb5';
const LINE = '#2a2e38';

// The same plate as on the site: white, black border, the blue IND mark on the left.
const NARROW = "font-family:'Roboto Condensed','Avenir Next Condensed','Arial Narrow',Arial,sans-serif";
const plateHtml = (value) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;border-collapse:separate;background:#fdfdfd;border-radius:10px"><tr><td style="padding:3px"><table role="presentation" cellpadding="0" cellspacing="0" bgcolor="#f6f6f6" style="border-collapse:separate;background:#f6f6f6;border:3px solid #14161a;border-radius:8px"><tr><td style="padding:4px 0 4px 9px"><img src="${PICTURES}/email-ind.png" width="20" height="27" alt="IND" style="display:block;border:0;${NARROW};font-size:9px;line-height:27px;font-weight:700;color:#1d4e9e"></td><td style="padding:4px 12px 4px 8px;${NARROW};font-size:26px;line-height:30px;font-weight:700;letter-spacing:1px;color:#14161a;white-space:nowrap">${esc(plate(value))}</td></tr></table></td></tr></table>`;

const row = ([name, value], strong) =>
  `<tr><td style="padding:11px 0;border-top:1px solid ${LINE};${FONT};font-size:15px;line-height:21px;color:${strong ? INK : DIM};${strong ? 'font-weight:700;' : ''}">${esc(name)}</td><td align="right" style="padding:11px 0 11px 16px;${String(value).length < 26 ? 'white-space:nowrap;' : ''}border-top:1px solid ${LINE};${FONT};font-size:15px;line-height:21px;color:${INK};${strong ? 'font-weight:700;' : ''}">${esc(value)}</td></tr>`;

/**
 * One email, as plain text and as a page.
 * preview: the line shown beside the subject in an inbox. rows: pairs of name and value. total: one last pair in bold.
 */
function render({ title, preview, lines = [], code, vehicle, rows = [], total, button, note }) {
  const home = site();
  const text = [
    title,
    ...lines,
    code && `Your code: ${code}`,
    [vehicle && `Vehicle: ${plate(vehicle)}`, ...[...rows, ...(total ? [total] : [])].map(([name, value]) => `${name}: ${value}`)].filter(Boolean).join('\n'),
    button && `${button.label}: ${home}${button.path}`,
    note,
  ].filter(Boolean).join('\n\n');

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(title)}</title></head>
<body bgcolor="#08090b" style="margin:0;padding:0;background:#08090b">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preview ?? lines[0] ?? title)}${'&#847;&zwnj;&nbsp;'.repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#08090b" style="background:#08090b"><tr><td align="center" style="padding:32px 14px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
<tr><td align="center" style="padding:4px 6px 26px"><a href="${esc(home)}/" style="text-decoration:none;color:${INK};${FONT};font-size:25px;line-height:30px;font-weight:800"><img src="${PICTURES}/email-logo.png" width="130" height="39" alt="" style="display:block;margin:0 auto 8px;border:0">AutoFlow</a></td></tr>
<tr><td height="4" bgcolor="#ff6a2b" style="height:4px;line-height:4px;font-size:0;background:#ff6a2b;border-radius:18px 18px 0 0">&nbsp;</td></tr>
<tr><td bgcolor="#13151b" style="background:#13151b;border-radius:0 0 18px 18px;padding:32px 28px">
<h1 style="margin:0 0 14px;${FONT};font-size:27px;line-height:32px;font-weight:800;color:${INK}">${esc(title)}</h1>
${lines.map((line) => `<p style="margin:0 0 14px;${FONT};font-size:16px;line-height:25px;color:${DIM}">${esc(line)}</p>`).join('\n')}
${code ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:12px 0 18px"><tr><td align="center" bgcolor="#08090b" style="background:#08090b;border:1px solid ${LINE};border-radius:14px;padding:22px 10px 22px 20px;${FONT};font-size:38px;line-height:44px;font-weight:800;letter-spacing:10px;color:#ff8a57">${esc(code)}</td></tr></table>` : ''}
${vehicle ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:12px 0 22px"><tr><td align="center" bgcolor="#1b1e26" style="background:#1b1e26;border-radius:14px;padding:24px 10px">${plateHtml(vehicle)}</td></tr></table>` : ''}
${rows.length || total ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;border-bottom:1px solid ${LINE}">${rows.map((r) => row(r)).join('')}${total ? row(total, true) : ''}</table>` : ''}
${button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 4px"><tr><td bgcolor="#ff6a2b" style="background:#ff6a2b;border-radius:999px"><a href="${esc(home + button.path)}" style="display:inline-block;padding:14px 28px;${FONT};font-size:16px;line-height:20px;font-weight:700;color:#190800;text-decoration:none">${esc(button.label)}</a></td></tr></table>` : ''}
${note ? `<p style="margin:18px 0 0;${FONT};font-size:14px;line-height:21px;color:${DIM}">${esc(note)}</p>` : ''}
</td></tr>
<tr><td style="padding:22px 6px 0;${FONT};font-size:13px;line-height:20px;color:#8b909b">You get this email because of your AutoFlow account.</td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}

module.exports = { PICTURES, render, rupees, when, plate };
