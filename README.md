# Mera AI — Render Par Deploy Karne Ki Guide

Yeh app aapke AI ko ek **real website** bana deta hai — koi bhi link se seedha chat kar sakta hai, koi code nahi dikhega.

## Kya-kya hai is folder me
- `app.py` — asli chat app (Gradio se bana)
- `requirements.txt` — zaroori libraries ki list
- `render.yaml` — Render ki settings (auto-configure)

## Step 1: GitHub par upload karo
Render seedha aapke computer se deploy nahi karta — pehle in files ko GitHub par daalna hoga:

1. [github.com](https://github.com) par account banao (agar nahi hai)
2. Naya repository banao (jaise `mera-ai-app`)
3. Is folder ki teeno files (`app.py`, `requirements.txt`, `render.yaml`) us repository me upload kar do
   - GitHub website par "Add file" → "Upload files" se seedha upload ho jayega, koi command line ki zaroorat nahi

## Step 2: Render par account banao
1. [render.com](https://render.com) par jao
2. "Get Started" → GitHub account se sign up karo (free hai)

## Step 3: Naya Web Service banao
1. Render dashboard me **"New +"** → **"Web Service"** par click karo
2. Apna GitHub repository connect karo (jo Step 1 me banaya)
3. Render `render.yaml` khud detect kar lega aur settings apne aap bhar dega
4. Neeche **"Create Web Service"** dabao

## Step 4: Wait karo
- Pehli baar build hone me **5-10 minute** lag sakte hain (model download ho raha hoga)
- Build complete hote hi ek link milega jaisa: `https://mera-ai-chat.onrender.com`

## Step 5: Link share karo!
Yeh link kisi ko bhi bhejo — unko sirf ek saaf chat website dikhegi, jaise ChatGPT jaisa interface. Koi code, koi notebook nazar nahi aayega.

---

## Zaroori baatein (Free plan ki limits)

- **Free plan par app "so jata hai"** agar 15 minute tak koi use na kare — dobara koi message aane par 30-50 second me phir se jag jata hai (thoda wait lagega, normal hai)
- **CPU par chalta hai** (GPU nahi) — isliye response thoda slow (10-20 second) aa sakta hai, khaaskar bade models ke saath
- Default `distilgpt2` model use ho raha hai — yeh chhota hai, isliye free plan ke limited memory (512MB) me bhi chal jata hai
- **Image generation (Stable Diffusion) is free setup me nahi hai** — wo bahut zyada memory maangta hai jo free Render plan me nahi milti. Us ke liye paid plan ya alag service chahiye hoga

## Apna trained model use karna ho to

Agar aap apna Colab me train kiya hua model use karna chahte ho (na ki plain distilgpt2):

1. Colab me apna trained model Hugging Face Hub par upload karo (isके liye Hugging Face par free account banake ek naya model repo banao, phir `model.push_to_hub("aapka-username/mera-coding-ai")` jaisa command use karo)
2. Render dashboard me apne Web Service ki **Environment** settings me jao
3. `MODEL_NAME` variable ki value badal kar apna model repo naam daal do (jaise `aapka-username/mera-coding-ai`)
4. Save karte hi Render apne aap restart ho kar naya model load kar lega
