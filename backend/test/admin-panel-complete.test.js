import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";

const ADMIN_TOKEN = "dev_admin_api_token_epicdrive_secure";
process.env.ADMIN_API_TOKEN = ADMIN_TOKEN;
process.env.NODE_ENV = "development";

test("Admin Overview API requires admin authorization", async () => {
  const app = createApp();
  const server = app.listen(0);
  const { port } = server.address();
  try {
    const unauth = await fetch(`http://127.0.0.1:${port}/api/admin/overview`);
    assert.equal(unauth.status, 401);

    const wrongToken = await fetch(`http://127.0.0.1:${port}/api/admin/overview`, {
      headers: { "x-admin-api-token": "wrong-token" },
    });
    assert.equal(wrongToken.status, 401);
  } finally {
    server.close();
  }
});

test("Public APIs are accessible without credentials", async () => {
  const app = createApp();
  const server = app.listen(0);
  const { port } = server.address();
  try {
    const dealsRes = await fetch(`http://127.0.0.1:${port}/api/deals`);
    assert.equal(dealsRes.status, 200);
    const dealsData = await dealsRes.json();
    assert.ok(Array.isArray(dealsData.deals));

    const testRes = await fetch(`http://127.0.0.1:${port}/api/testimonials`);
    assert.equal(testRes.status, 200);
    const testData = await testRes.json();
    assert.ok(Array.isArray(testData.testimonials));

    const gallRes = await fetch(`http://127.0.0.1:${port}/api/gallery`);
    assert.equal(gallRes.status, 200);
    const gallData = await gallRes.json();
    assert.ok(Array.isArray(gallData.items));

    const setRes = await fetch(`http://127.0.0.1:${port}/api/settings`);
    assert.equal(setRes.status, 200);
    const setData = await setRes.json();
    assert.ok(setData.settings && typeof setData.settings.brand === "string");
  } finally {
    server.close();
  }
});

test("Enquiry submission validates required fields", async () => {
  const app = createApp();
  const server = app.listen(0);
  const { port } = server.address();
  try {
    const invalid = await fetch(`http://127.0.0.1:${port}/api/enquiries`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Tester" }), // missing email, subject, message
    });
    assert.equal(invalid.status, 400);
    const data = await invalid.json();
    assert.match(data.error, /required/i);
  } finally {
    server.close();
  }
});

test("Admin endpoints reject unauthenticated access across all sections", async () => {
  const app = createApp();
  const server = app.listen(0);
  const { port } = server.address();
  try {
    const endpoints = [
      "/api/admin/overview",
      "/api/admin/bookings",
      "/api/admin/customers",
      "/api/admin/deals",
      "/api/admin/follow-ups",
      "/api/admin/follow-up-reports",
      "/api/admin/follow-up-reports/507f1f77bcf86cd799439011",
      "/api/admin/follow-up-reports/507f1f77bcf86cd799439011/download",
      "/api/admin/enquiries",
      "/api/admin/testimonials",
      "/api/admin/gallery",
      "/api/admin/settings",
    ];

    for (const ep of endpoints) {
      const res = await fetch(`http://127.0.0.1:${port}${ep}`);
      assert.equal(res.status, 401, `Expected 401 on ${ep}`);
    }

    const reportCreate = await fetch(`http://127.0.0.1:${port}/api/admin/follow-up-reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reportType: "daily", selectedDate: "2026-12-03" }),
    });
    assert.equal(reportCreate.status, 401);
  } finally {
    server.close();
  }
});
