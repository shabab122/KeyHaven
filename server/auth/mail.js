import nodemailer from 'nodemailer';

export function makeMailSender({ smtp }) {
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    requireTLS: true, // Port 587 must upgrade to TLS; keep certificate checks enabled.
    auth: { user: smtp.user, pass: smtp.pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    logger: false,
    debug: false,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return async ({ to, code, purpose }) => {
    if (!smtp.user || !smtp.pass) throw new Error('SMTP not configured');
    const result = await transport.sendMail({
      from: { name: 'Keyhaven', address: smtp.user },
      to,
      subject:
        purpose === 'enable' ? 'Confirm Keyhaven email verification' : 'Your Keyhaven sign-in code',
      text: `Your Keyhaven code is ${code}.\nIt expires in 5 minutes and works once.\nDo not share this code. If you did not request it, ignore this email.`,
    });
    if (!result.accepted?.length || result.rejected?.length)
      throw new Error('Recipient not accepted');
  };
}
