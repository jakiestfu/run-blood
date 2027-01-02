export function codeOnly(source: string) {
  return source.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"""[\s\S]*?"""|"(?:[^"\\]|\\.)*"/g, " ");
}

// Detect the conventional source entry only. The compiler still checks the app.
export function isWebApp(source: string) {
  const code = codeOnly(source);
  return !/\bfn\s+main\s*\(/.test(code) && /\bfn\s+app\s*\(\s*\)\s*->\s*web\s*\.\s*App\s*</.test(code);
}

export function isBloodFile(name: string) {
  return /\.blood$/i.test(name);
}

export function detectMode(name: string, source: string) {
  return /(?:^|[._-])tests?\.blood$/i.test(name) ? "test" : isWebApp(source) ? "web" : "run";
}
