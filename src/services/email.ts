import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { HttpError } from '../middlewares/errorHandler';

export async function sendPasswordResetCode(
  to: string,
  code: string,
): Promise<void> {
  if (!env.smtp.user || !env.smtp.pass) {
    console.error('[email] SMTP não configurado', {
      hasUser: Boolean(env.smtp.user),
      hasPass: Boolean(env.smtp.pass),
      host: env.smtp.host,
      port: env.smtp.port,
    });
    throw new HttpError(
      500,
      'Envio de e-mail não configurado. Defina SMTP_USER e SMTP_PASS.',
    );
  }

  const transporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.port === 465,
    auth: {
      user: env.smtp.user,
      pass: env.smtp.pass,
    },
  });

  try {
    console.log('[email] Enviando código de reset', {
      to,
      host: env.smtp.host,
      port: env.smtp.port,
      user: env.smtp.user,
    });

    const info = await transporter.sendMail({
      from: `"${env.smtp.fromName}" <${env.smtp.user}>`,
      to,
      subject: 'Código para redefinir senha',
      text:
        `Seu código de 6 dígitos para redefinir a senha é: ${code}\n\n` +
        `Ele expira em ${env.passwordResetTtlMinutes} minutos. ` +
        'Se você não solicitou essa alteração, ignore este e-mail.',
      html:
        `<p>Seu código de 6 dígitos para redefinir a senha é:</p>` +
        `<p style="font-size:24px;font-weight:bold;letter-spacing:4px;">${code}</p>` +
        `<p>Ele expira em ${env.passwordResetTtlMinutes} minutos.</p>` +
        `<p>Se você não solicitou essa alteração, ignore este e-mail.</p>`,
    });

    console.log('[email] Código enviado', {
      to,
      messageId: info.messageId,
      response: info.response,
    });
  } catch (err) {
    console.error('[email] Falha ao enviar código de reset', {
      to,
      host: env.smtp.host,
      port: env.smtp.port,
      user: env.smtp.user,
      error: err instanceof Error ? err.message : err,
      stack: err instanceof Error ? err.stack : undefined,
    });
    throw new HttpError(500, 'Falha ao enviar o e-mail com o código.');
  }
}
