import assert from "node:assert/strict";
import { test } from "node:test";
import { validateFollowUpInput } from "../src/controllers/adminController.js";
import FollowUp from "../src/models/FollowUp.js";

function validFollowUp(overrides = {}) {
  return {
    customerName: "Alex Example",
    leadSource: "WhatsApp",
    mobileNumber: "+91 98765 43210",
    customerReply: "Asked about an SUV for the weekend.",
    followUpDate: "2026-12-03",
    notes: "Call after 5 PM.",
    ...overrides,
  };
}

test("normalizes valid follow-up data", () => {
  const followUp = validateFollowUpInput(validFollowUp());

  assert.equal(followUp.customerName, "Alex Example");
  assert.equal(followUp.leadSource, "WhatsApp");
  assert.equal(followUp.mobileNumber, "+91 98765 43210");
  assert.ok(followUp.followUpDate instanceof Date);
  assert.equal(followUp.notes, "Call after 5 PM.");
});

test("requires all mandatory follow-up fields", () => {
  for (const [field, value] of Object.entries({
    customerName: "",
    leadSource: "Website",
    customerReply: "",
    followUpDate: "",
  })) {
    assert.throws(() => validateFollowUpInput(validFollowUp({ [field]: value })));
  }
});

test("accepts empty optional mobile number and notes", async () => {
  const input = validateFollowUpInput(validFollowUp({ mobileNumber: "", notes: "" }));
  const record = new FollowUp({ ...input, serialNumber: 1 });

  assert.equal(input.mobileNumber, "");
  assert.equal(input.notes, "");
  await assert.doesNotReject(record.validate());
});

test("normalizes omitted optional mobile number and notes to empty values", () => {
  const input = validateFollowUpInput(validFollowUp({ mobileNumber: undefined, notes: undefined }));

  assert.equal(input.mobileNumber, "");
  assert.equal(input.notes, "");
});

test("accepts and validates supplied optional mobile number and notes", async () => {
  const input = validateFollowUpInput(validFollowUp());
  const record = new FollowUp({ ...input, serialNumber: 2 });

  assert.equal(input.mobileNumber, "+91 98765 43210");
  assert.equal(input.notes, "Call after 5 PM.");
  await assert.doesNotReject(record.validate());
});

test("rejects an invalid mobile number or follow-up date", () => {
  assert.throws(() => validateFollowUpInput(validFollowUp({ mobileNumber: "123" })), /valid mobile number/);
  assert.throws(() => validateFollowUpInput(validFollowUp({ followUpDate: "not-a-date" })), /valid date/);
});