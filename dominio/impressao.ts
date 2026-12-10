/** Impressão digital curta e igual em qualquer aparelho. Não é segurança, é para reconhecer repetição. */
export function impressao(texto: string): string {
  let saida = '';
  for (let semente = 1; semente <= 4; semente++) {
    let a = 0xdeadbeef ^ semente, b = 0x41c6ce57 ^ semente;
    for (let i = 0; i < texto.length; i++) { const c = texto.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    saida += (a >>> 0).toString(16).padStart(8, '0');
  }
  return saida;
}
