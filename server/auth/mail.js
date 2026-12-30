import nodemailer from 'nodemailer';

const linkSubjects = {
  'link-register': 'Finish creating your Keyhaven account',
  'link-reset': 'Reset your Keyhaven password',
  'link-verify': 'Verify your Keyhaven email address',
  'link-change': 'Confirm your new Keyhaven email address',
};
const notices = {
  'notice-factor':
    'Your Keyhaven sign-in methods or backup codes were changed. Existing sessions were revoked.',
  'notice-password': 'Your Keyhaven password was changed. Existing sessions were revoked.',
  'notice-email': 'Your Keyhaven email address was changed. Existing sessions were revoked.',
  'notice-recovery': 'Your Keyhaven recovery key was replaced. Existing sessions were revoked.',
};
export function makeMailSender({ smtp }) {
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    requireTLS: true,
    auth: { user: smtp.user, pass: smtp.pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    logger: false,
    debug: false,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return async ({ to, code, purpose, url }) => {
    if (!smtp.user || !smtp.pass) throw new Error('SMTP not configured');
    let subject, text;
    if (linkSubjects[purpose]) {
      subject = linkSubjects[purpose];
      text =
        subject +
        '\n\n' +
        url +
        '\n\nThis link expires in 15 minutes and works once. Do not forward it. If you did not request it, ignore this message.';
    } else if (notices[purpose]) {
      subject = 'Keyhaven security notification';
      text = notices[purpose] + '\nIf this was not you, review your account immediately.';
    } else {
      subject =
        purpose === 'enable' ? 'Confirm Keyhaven email verification' : 'Your Keyhaven sign-in code';
      text = `Your Keyhaven code is ${code}.\nIt expires in 5 minutes and works once.\nDo not share this code. If you did not request it, ignore this email.`;
    }
    const result = await transport.sendMail({
      from: { name: 'Keyhaven', address: smtp.user },
      to,
      subject,
      text,
    });
    if (!result.accepted?.length || result.rejected?.length)
      throw new Error('Recipient not accepted');
  };
}
