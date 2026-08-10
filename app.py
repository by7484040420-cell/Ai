"""
Mera AI - Render par deploy hone wala chat app.
Hugging Face se model load karta hai aur Gradio se ek website jaisa
chat interface banata hai.
"""

import os
import warnings

warnings.filterwarnings("ignore")

import gradio as gr
from transformers import pipeline

# -----------------------------------------------------------------
# SETTINGS - Yahan apna Hugging Face model ka naam daalo
# -----------------------------------------------------------------
# Agar aapne apna trained model Hugging Face Hub par upload kiya hai,
# to uska repo naam yahan daalo, jaise: "aapka-username/mera-coding-ai"
# Agar nahi kiya, to yeh default chhota model use hoga.
MODEL_NAME = os.environ.get("MODEL_NAME", "distilgpt2")
MERA_AI_NAAM = os.environ.get("AI_NAAM", "Bipin")

# -----------------------------------------------------------------
# Model load karo (app start hote hi ek baar load hoga)
# -----------------------------------------------------------------
print(f"Model load ho raha hai: {MODEL_NAME} ...")
generator = pipeline("text-generation", model=MODEL_NAME, tokenizer=MODEL_NAME)
print("Model load ho gaya!")

# -----------------------------------------------------------------
# Identity handling - "tum kaun ho" jaise sawalon ka pakka jawab
# -----------------------------------------------------------------
IDENTITY_QUESTIONS = [
    "tum kaun ho", "who are you", "aap kaun ho", "tumhara naam kya hai",
    "what is your name", "who made you", "tumhe kisne banaya",
]


def apna_ai_se_pucho(sawal: str) -> str:
    """Sawal poochne par jawab deta hai, identity sawal khud handle karta hai."""
    sawal_lower = sawal.lower().strip()

    if any(q in sawal_lower for q in IDENTITY_QUESTIONS):
        return f"Mai {MERA_AI_NAAM} hoon, ek AI assistant."

    try:
        output = generator(
            sawal,
            max_length=80,
            num_return_sequences=1,
            pad_token_id=generator.tokenizer.eos_token_id,
        )
        return output[0]["generated_text"]
    except Exception as e:
        return f"Kuch gadbad hui: {e}"


def website_chat_function(message, history):
    return apna_ai_se_pucho(message)


# -----------------------------------------------------------------
# Gradio website interface
# -----------------------------------------------------------------
chat_website = gr.ChatInterface(
    fn=website_chat_function,
    title=f"{MERA_AI_NAAM} — Mera AI Assistant",
    description=f"Namaste! Mai {MERA_AI_NAAM} hoon. Mujhse kuch bhi poochein, khaaskar coding se juda.",
    examples=["tum kaun ho", "def calculate_area(", "tumhe kisne banaya"],
)

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 7860))
    chat_website.launch(server_name="0.0.0.0", server_port=port)
