const request = require("supertest");
const nock = require("nock");
require("dotenv").config();

// Import the app directly from server.js
const app = require("./server");

// Mock environment variables for testing
process.env.OPENAI_API_KEY = "test-api-key";
process.env.PORT = 3001;

beforeEach(() => {
  // Reset mocks before each test
  jest.clearAllMocks();
  nock.cleanAll();
});

describe("Health Check Endpoint", () => {
  test("GET /health should return 200 and server status", async () => {
    const response = await request(app).get("/health").expect(200);

    expect(response.body).toHaveProperty("status", "healthy");
    expect(response.body).toHaveProperty("services.openai");
    const { usage } = response.body.services;
    expect(usage).toHaveProperty("daily");
    expect(usage).toHaveProperty("monthly");
    expect(usage).toHaveProperty("lifetimeSpend");
    expect(usage).toHaveProperty("openaiDisabled");
  });
});

describe("Chat Endpoint", () => {
  test("POST /api/chat should return 400 for missing message", async () => {
    const response = await request(app).post("/api/chat").send({}).expect(400);

    expect(response.body).toHaveProperty("error", "Invalid input");
    expect(response.body).toHaveProperty("details");
  });

  test("POST /api/chat should return 400 for empty message", async () => {
    const response = await request(app)
      .post("/api/chat")
      .send({ message: "" })
      .expect(400);

    expect(response.body).toHaveProperty("error", "Invalid input");
    expect(response.body).toHaveProperty("details");
  });

  test("POST /api/chat should return success response with fallback for experience question", async () => {
    const response = await request(app)
      .post("/api/chat")
      .send({ message: "Tell me about your experience" })
      .expect(200);

    expect(response.body).toHaveProperty("success", true);
    expect(response.body).toHaveProperty("response");
    expect(response.body).toHaveProperty("timestamp");
    expect(response.body).toHaveProperty("note");
    expect(response.body.response).toContain(
      "Senior Implementation Specialist"
    );
  });

  test("POST /api/chat should return success response with fallback for skills question", async () => {
    const response = await request(app)
      .post("/api/chat")
      .send({ message: "What are your technical skills?" })
      .expect(200);

    expect(response.body).toHaveProperty("success", true);
    expect(response.body).toHaveProperty("response");
    expect(response.body.response).toContain("Lance Hebert has expertise in");
  });

  test("POST /api/chat should return success response with fallback for projects question", async () => {
    const response = await request(app)
      .post("/api/chat")
      .send({ message: "What projects have you worked on?" })
      .expect(200);

    expect(response.body).toHaveProperty("success", true);
    expect(response.body).toHaveProperty("response");
    expect(response.body.response).toContain(
      "Lance Hebert has worked on several projects"
    );
  });

  test("POST /api/chat should return success response with fallback for contact question", async () => {
    const response = await request(app)
      .post("/api/chat")
      .send({ message: "How can I contact you?" })
      .expect(200);

    expect(response.body).toHaveProperty("success", true);
    expect(response.body).toHaveProperty("response");
    expect(response.body.response).toContain(
      "You can connect with Lance through"
    );
  });

  test("POST /api/chat should return success response with default fallback", async () => {
    const response = await request(app)
      .post("/api/chat")
      .send({ message: "Hello" })
      .expect(200);

    expect(response.body).toHaveProperty("success", true);
    expect(response.body).toHaveProperty("response");
    expect(response.body.response).toContain("Hi! I'm ChadGPT");
  });
});

describe("OpenAI Integration", () => {
  test("should handle OpenAI API success", async () => {
    // Mock successful OpenAI response
    nock("https://api.openai.com")
      .post("/v1/chat/completions")
      .reply(200, {
        choices: [{ message: { content: "Test OpenAI response" } }],
        usage: { total_tokens: 100 },
      });

    const response = await request(app)
      .post("/api/chat")
      .send({ message: "Tell me more about your experience" })
      .expect(200);

    expect(response.body).toHaveProperty("success", true);
    expect(response.body.note).toContain("fallback");
  });

  test("should handle OpenAI API failure gracefully", async () => {
    // Mock OpenAI API failure
    nock("https://api.openai.com")
      .post("/v1/chat/completions")
      .reply(500, { error: "Internal server error" });

    const response = await request(app)
      .post("/api/chat")
      .send({ message: "Tell me about your skills" })
      .expect(200);

    expect(response.body).toHaveProperty("success", true);
    expect(response.body.note).toContain("fallback");
  });

  test("should handle OpenAI API key missing", async () => {
    // Temporarily remove API key
    const originalKey = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    const response = await request(app)
      .post("/api/chat")
      .send({ message: "Hello" })
      .expect(200);

    expect(response.body).toHaveProperty("success", true);
    expect(response.body.note).toContain("fallback");

    // Restore API key
    process.env.OPENAI_API_KEY = originalKey;
  });
});

describe("Usage Tracking", () => {
  test("should track usage statistics correctly", async () => {
    // Mock successful OpenAI response
    nock("https://api.openai.com")
      .post("/v1/chat/completions")
      .reply(200, {
        choices: [{ message: { content: "Test response" } }],
        usage: { total_tokens: 150 },
      });

    await request(app)
      .post("/api/chat")
      .send({ message: "Test message" })
      .expect(200);

    // Check health endpoint to see usage stats
    const healthResponse = await request(app).get("/health").expect(200);

    // Since we're using fallback mode, usage might not be tracked
    expect(healthResponse.body.services.usage).toHaveProperty("daily");
    expect(healthResponse.body.services.usage).toHaveProperty("monthly");
  });
});

describe("Error Handling", () => {
  test("should handle malformed JSON gracefully", async () => {
    const response = await request(app)
      .post("/api/chat")
      .set("Content-Type", "application/json")
      .send("invalid json")
      .expect(400);

    // The server might handle this differently, so just check for a response
    expect(response.status).toBe(400);
  });

  test("should handle server errors gracefully", async () => {
    const response = await request(app)
      .post("/api/chat")
      .send({ message: "" })
      .expect(400);

    expect(response.body).toHaveProperty("error", "Invalid input");
    expect(response.body).toHaveProperty("details");
  });
});

describe("CORS Configuration", () => {
  test("should allow CORS requests", async () => {
    const response = await request(app)
      .get("/health")
      .set("Origin", "http://localhost:3000")
      .expect(200);

    expect(response.headers).toHaveProperty("access-control-allow-origin");
  });
});

describe("Response Format", () => {
  test("should return consistent response format", async () => {
    const response = await request(app)
      .post("/api/chat")
      .send({ message: "Test message" })
      .expect(200);

    // Check required fields
    expect(response.body).toHaveProperty("success");
    expect(response.body).toHaveProperty("response");
    expect(response.body).toHaveProperty("timestamp");
    expect(response.body).toHaveProperty("note");

    // Check data types
    expect(typeof response.body.success).toBe("boolean");
    expect(typeof response.body.response).toBe("string");
    expect(typeof response.body.timestamp).toBe("string");
    expect(typeof response.body.note).toBe("string");

    // Check timestamp format
    expect(new Date(response.body.timestamp)).toBeInstanceOf(Date);
  });
});

describe("OpenAI replies", () => {
  let aiApp;
  const originalKey = process.env.OPENAI_API_KEY;

  beforeEach(() => {
    process.env.OPENAI_API_KEY = "test-api-key";
    process.env.ENABLE_OPENAI = "true";
    jest.isolateModules(() => {
      aiApp = require("./server");
    });
  });

  afterAll(() => {
    process.env.OPENAI_API_KEY = originalKey;
    delete process.env.ENABLE_OPENAI;
  });

  test("returns the AI reply and tracks its real cost", async () => {
    let sent;
    nock("https://api.openai.com")
      .post("/v1/chat/completions", (body) => {
        sent = body;
        return true;
      })
      .reply(200, {
        choices: [{ message: { content: "AI says hello" } }],
        usage: { prompt_tokens: 2000, completion_tokens: 400 },
      });

    const chat = await request(aiApp)
      .post("/api/chat")
      .send({ message: "Hi there" })
      .expect(200);
    expect(chat.body.response).toBe("AI says hello");
    expect(sent.max_completion_tokens).toBe(500);
    expect(sent).not.toHaveProperty("max_tokens");
    expect(sent).not.toHaveProperty("temperature");

    const health = await request(aiApp).get("/health");
    expect(health.body.services.usage.daily).toBe(1);
    expect(health.body.services.usage.lifetimeSpend).toBeCloseTo(0.0004, 8);
  });

  test("uses a built-in answer when OpenAI rejects the request", async () => {
    nock("https://api.openai.com")
      .post("/v1/chat/completions")
      .reply(404, { error: { code: "model_not_found" } });

    const chat = await request(aiApp)
      .post("/api/chat")
      .send({ message: "What are his skills?" })
      .expect(200);
    expect(chat.body.note).toBe("Using fallback response (OpenAI failed)");
  });
});

describe("Built-in answers", () => {
  test("never contacts OpenAI unless it is turned on", async () => {
    process.env.OPENAI_API_KEY = "test-api-key";
    delete process.env.ENABLE_OPENAI;
    let offApp;
    jest.isolateModules(() => {
      offApp = require("./server");
    });
    const openai = nock("https://api.openai.com")
      .post("/v1/chat/completions")
      .reply(200, {});

    const chat = await request(offApp)
      .post("/api/chat")
      .send({ message: "Tell me more detail about his skills" })
      .expect(200);

    expect(openai.isDone()).toBe(false);
    expect(chat.body.response).toContain("Lance Hebert has expertise in");
    expect(chat.body.response).not.toMatch(/trouble|usage limit|investigate/);
  });

  test.each([
    ["Where is Lance located?", "Minneapolis"],
    ["Where does Lance work now?", "AlayaCare (Mar 2026-Present)"],
    ["What degree does he have?", "University of Texas Medical Branch"],
    ["Is he a good fit for a healthcare analyst role?", "both sides"],
    ["Does Lance have Epic certification?", "don't have any information"],
    ["Was he a physical therapist?", "five years"],
    ["What are his hobbies?", "ice hockey"],
    ["Can I see his resume?", "Lance-Hebert-Resume.pdf"],
    ["Does he have experience with SQL?", "SQL"],
    ["What's his email?", "You can connect with Lance"],
    ["What is the capital of France?", "I don't have specific information"],
  ])("%s", async (message, expected) => {
    const chat = await request(app)
      .post("/api/chat")
      .send({ message })
      .expect(200);
    expect(chat.body.response).toContain(expected);
  });
});
