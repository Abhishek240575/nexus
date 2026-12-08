import nodemailer from 'nodemailer';
const t = () => nodemailer.createTransport({
  host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
  secure: Number(process.env.SMTP_PORT) === 465,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
});
export async function sendEmailOtp(to: string, code: string) {
  await t().sendMail({
    from: process.env.EMAIL_FROM || process.env.SMTP_USER, to,
    subject: 'Your Deemona verification code',
    text: `Your Deemona verification code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`,
    html: `<p>Your Deemona verification code is</p><h2 style="letter-spacing:4px">${code}</h2><p>It expires in 10 minutes. If you did not request this, ignore this email.</p>`,
  });
}
