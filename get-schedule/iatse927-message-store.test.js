import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./iatse927-firestore-auth.js", () => ({
  getFirestoreProjectId: vi.fn(() => "test-project"),
  getGcloudAccessToken: vi.fn(async () => "test-token"),
  isFirestoreCredentialsError: vi.fn(() => false),
  shouldPreferFirestoreRest: vi.fn(() => true),
  firestoreStringValue: vi.fn(),
  firestoreTimestampValue: vi.fn()
}));

import { appendMessage, resetStoreForTests } from "./iatse927-message-store.js";

function response({ ok = true, status = 200, json = [], text = "" } = {}) {
  return {
    ok,
    status,
    json: vi.fn(async () => json),
    text: vi.fn(async () => text)
  };
}

describe("appendMessage REST storage", () => {
  beforeEach(() => {
    resetStoreForTests();
    vi.restoreAllMocks();
  });

  it("checks automatic single-field indexes before creating the message", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(response({ json: { name: "created" } }));

    const result = await appendMessage("Confirmed Dec 6 at 10pm", {
      messageId: "sms-123"
    });

    expect(result.appended).toBe(true);
    expect(result.id).toMatch(/^msg-/);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const firstQuery = JSON.parse(fetchMock.mock.calls[0][1].body);
    const secondQuery = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(firstQuery.structuredQuery.where).toEqual({
      fieldFilter: {
        field: { fieldPath: "messageId" },
        op: "EQUAL",
        value: { stringValue: "sms-123" }
      }
    });
    expect(secondQuery.structuredQuery.where.fieldFilter.field.fieldPath).toBe("contentHash");
    expect(firstQuery.structuredQuery.where.compositeFilter).toBeUndefined();
    expect(fetchMock.mock.calls[2][0]).toContain(
      "/documents/iatse927_messages?documentId=msg-"
    );
  });

  it("does not create a duplicate when the message id already exists", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      response({
        json: [
          {
            document: {
              name: "projects/test-project/databases/(default)/documents/iatse927_messages/existing"
            }
          }
        ]
      })
    );

    await expect(
      appendMessage("Confirmed Dec 6 at 10pm", { messageId: "sms-123" })
    ).resolves.toEqual({ appended: false, id: "existing" });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
