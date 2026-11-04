import bcrypt from "bcrypt";

export const hashPassword = (plain: string, rounds: number) => bcrypt.hash(plain, rounds);

export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

let dummyHash: Promise<string> | undefined;

/**
 * Compare le mot de passe à un hachage factice lorsque l'e-mail est inconnu (D5) : le temps de réponse reste
 * comparable à celui d'un vrai compte et ne révèle pas son existence.
 */
export async function verifyAgainstDummy(plain: string, rounds: number): Promise<false> {
  dummyHash ??= bcrypt.hash("mot-de-passe-factice-non-utilisable", rounds);
  await bcrypt.compare(plain, await dummyHash);
  return false;
}
