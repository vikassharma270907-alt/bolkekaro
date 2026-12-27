import { SarvamAIClient } from "sarvamai";

const apiKey = process.env.SARVAM_API_KEY?.trim();
if (!apiKey) {
  console.error("SARVAM_API_KEY is not set in the environment.");
  process.exit(1);
}

const client = new SarvamAIClient({ apiSubscriptionKey: apiKey });

const response = await client.chat.completions({
  model: "sarvam-105b-conversations",
  messages: [
    { role: "user", content: "Say hello in one short sentence in Hinglish." },
  ],
  max_tokens: 100,
});

console.log(response.choices[0]?.message?.content);
