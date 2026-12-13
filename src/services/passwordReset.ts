import crypto from 'crypto';
import { auth, db } from '../config/firebase';
import { env } from '../config/env';
import { HttpError } from '../middlewares/errorHandler';
import { sendPasswordResetCode } from './email';

const COLLECTION = 'passwordResetCodes';
const MAX_ATTEMPTS = 5;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hashCode(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

function generateCode(): string {
  return String(100000 + crypto.randomInt(900000));
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function requestPasswordReset(emailRaw: string): Promise<{
  message: string;
}> {
  const email = normalizeEmail(emailRaw);
  if (!isValidEmail(email)) {
    throw new HttpError(400, 'Informe um e-mail válido.');
  }

  let userExists = false;
  try {
    await auth.getUserByEmail(email);
    userExists = true;
  } catch {
    userExists = false;
  }

  if (userExists) {
    const code = generateCode();
    const expiresAt = Date.now() + env.passwordResetTtlMinutes * 60 * 1000;

    await db.collection(COLLECTION).doc(email).set({
      email,
      codeHash: hashCode(code),
      expiresAt,
      attempts: 0,
      createdAt: Date.now(),
    });

    await sendPasswordResetCode(email, code);
  }

  // Resposta genérica para não revelar se o e-mail existe.
  return {
    message:
      'Se o e-mail estiver cadastrado, enviaremos um código de 6 dígitos.',
  };
}

async function loadValidResetDoc(email: string, code: string) {
  const ref = db.collection(COLLECTION).doc(email);
  const snap = await ref.get();

  if (!snap.exists) {
    throw new HttpError(400, 'Código inválido ou expirado.');
  }

  const data = snap.data() ?? {};
  const expiresAt = Number(data.expiresAt ?? 0);
  const attempts = Number(data.attempts ?? 0);

  if (!expiresAt || Date.now() > expiresAt) {
    await ref.delete();
    throw new HttpError(400, 'Código inválido ou expirado.');
  }

  if (attempts >= MAX_ATTEMPTS) {
    await ref.delete();
    throw new HttpError(429, 'Muitas tentativas. Solicite um novo código.');
  }

  if (data.codeHash !== hashCode(code)) {
    await ref.update({ attempts: attempts + 1 });
    throw new HttpError(400, 'Código inválido.');
  }

  return ref;
}

export async function verifyResetCode(
  emailRaw: string,
  codeRaw: string,
): Promise<{ valid: boolean }> {
  const email = normalizeEmail(emailRaw);
  const code = String(codeRaw ?? '').trim();

  if (!isValidEmail(email)) {
    throw new HttpError(400, 'Informe um e-mail válido.');
  }
  if (!/^\d{6}$/.test(code)) {
    throw new HttpError(400, 'Informe o código de 6 dígitos.');
  }

  await loadValidResetDoc(email, code);
  return { valid: true };
}

export async function resetPasswordWithCode(
  emailRaw: string,
  codeRaw: string,
  newPassword: string,
): Promise<{ message: string }> {
  const email = normalizeEmail(emailRaw);
  const code = String(codeRaw ?? '').trim();
  const password = String(newPassword ?? '');

  if (!isValidEmail(email)) {
    throw new HttpError(400, 'Informe um e-mail válido.');
  }
  if (!/^\d{6}$/.test(code)) {
    throw new HttpError(400, 'Informe o código de 6 dígitos.');
  }
  if (password.length < 6) {
    throw new HttpError(400, 'A senha deve ter pelo menos 6 caracteres.');
  }

  const ref = await loadValidResetDoc(email, code);

  let user;
  try {
    user = await auth.getUserByEmail(email);
  } catch {
    await ref.delete();
    throw new HttpError(404, 'Usuário não encontrado.');
  }

  await auth.updateUser(user.uid, { password });
  await ref.delete();

  return { message: 'Senha alterada com sucesso.' };
}
