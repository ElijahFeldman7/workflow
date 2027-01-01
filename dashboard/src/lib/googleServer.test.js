import { serverStatus, serverToken } from "./googleServer";

jest.mock("../firebase", () => ({ auth: { currentUser: { email: "a@b.c", getIdToken: () => Promise.resolve("id-token") } } }));

const reply = (status, body) =>
  Promise.resolve({ status, headers: { get: () => "application/json" }, json: () => Promise.resolve(body) });

afterEach(() => {
  delete global.fetch;
});

test("asks our server with the signed-in user's ID token", async () => {
  global.fetch = jest.fn(() => reply(200, { access_token: "ya29.x", expires_in: 3599 }));
  expect(await serverToken()).toEqual({ token: "ya29.x", expiresIn: 3599 });
  expect(global.fetch).toHaveBeenCalledWith("/api/google/token", expect.objectContaining({ method: "POST", headers: expect.objectContaining({ authorization: "Bearer id-token" }) }));
});

test("no server, or not connected, means nothing rather than an error", async () => {
  global.fetch = jest.fn(() => reply(404, { error: "not connected" }));
  expect(await serverToken()).toBeNull();
  global.fetch = jest.fn(() => Promise.reject(new Error("offline")));
  expect(await serverToken()).toBeNull();
  expect(await serverStatus()).toEqual({ configured: false, connected: false });
  global.fetch = jest.fn(() => Promise.resolve({ status: 200, headers: { get: () => "text/html" }, json: () => Promise.reject() }));
  expect(await serverStatus()).toEqual({ configured: false, connected: false });
});
