import os
import sys
from sarvamai import SarvamAI

api_key = os.environ.get("SARVAM_API_KEY", "").strip()
if not api_key:
    sys.exit("SARVAM_API_KEY is not set in the environment.")

client = SarvamAI(api_subscription_key=api_key)

response = client.chat.completions(
    model="sarvam-105b-conversations",
    messages=[
        {"role": "user", "content": "Say hello in one short sentence in Hinglish."},
    ],
    max_tokens=100,
)

print(response.choices[0].message.content)
