import page from "./src/index.html";

const server = Bun.serve({
  hostname: "localhost",
  port: 3000,
  development: true,
  routes: { "/": page },
});

console.log(`Development UI on ${server.url}`);
