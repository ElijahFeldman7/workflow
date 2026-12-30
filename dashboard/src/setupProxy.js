// Local development: run `node director/server.js` for FCPS sign-in.
const { createProxyMiddleware } = require("http-proxy-middleware");

module.exports = (app) => {
  app.use("/api", createProxyMiddleware({ target: "http://localhost:8080" }));
};
