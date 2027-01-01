const host = "localhost:3000";
const folder = `${import.meta.dir}/dist`;

const files = new Map<string, string>();
try {
  for (const name of new Bun.Glob("**/*").scanSync(folder)) {
    files.set(`/${name.replaceAll("\\", "/")}`, `${folder}/${name}`);
  }
} catch {
  files.clear();
}

const page = files.get("/index.html");
if (!page) {
  console.error("The UI isn't built yet. Run: bun run build");
  process.exit(1);
}
files.set("/", page);

const headers = {
  "Cache-Control": "no-cache",
  "Content-Security-Policy": [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src http://127.0.0.1:8080",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; "),
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

Bun.serve({
  hostname: "localhost",
  port: 3000,
  fetch(request) {
    if (request.headers.get("host") !== host) {
      return Response.redirect(`http://${host}/`, 302);
    }
    const file = files.get(new URL(request.url).pathname);
    if (!file) {
      return new Response("Not found", { status: 404 });
    }
    return new Response(Bun.file(file), { headers });
  },
});

console.log(`UI on http://${host}`);
