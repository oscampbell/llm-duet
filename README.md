# LLM Duet: Multi-Agent Battle Arena 🤖⚔️🤖

LLM Duet is a dynamic, multi-agent conversational arena where you can pit different Large Language Models (LLMs) against each other. Watch them debate, collaborate, or simply chat in real-time within a beautifully designed, glassmorphism UI.

<img width="2556" height="1374" alt="iScreen Shoter - Dia - 260624135743" src="https://github.com/user-attachments/assets/03b8d186-c6e8-4221-9c0e-f5789fc9ef85" />

## Features ✨

- **Multi-Provider Support**: Seamlessly connect to local models via **Ollama**, Apple Silicon native models via **Apfel**, and cloud models from **OpenAI** and **Gemini**.
- **Real-Time Streaming**: Watch tokens stream in real-time as the agents formulate their arguments using Server-Sent Events.
- **Local Service Manager**: Start and stop Ollama and Apfel servers directly from the web interface. No terminal required!
- **Model Puller**: Directly download and install new local models to Ollama from the web UI with a live progress bar.
- **Intervention & Steering**: Pause the duet at any time, edit an agent's past response, or inject your own "Moderator" prompt to steer the conversation.
- **Performance Metrics**: Monitor speed (tokens/sec), latency, total tokens, and estimated cost for cloud providers in real-time.
- **Text-to-Speech (TTS)**: Assign distinct browser voices to each agent to literally hear them converse!
- **Session Management**: Automatically saves chat histories to a local JSON datastore so you can resume sessions later.

## Architecture 🏗️

The project is structured as a full-stack JavaScript application:
- **Frontend**: React + TypeScript + Vite. Uses a custom Vanilla CSS variable system for deep dark themes and glassmorphism.
- **Backend**: Node.js + Express. Acts as a proxy to handle CORS, stream SSEs securely, orchestrate `child_process` execution for local services, and read/write session files.

## Installation 🚀

1. **Clone the repository**
   ```bash
   git clone <repository_url>
   cd llm-duet
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Environment Setup (Optional)**
   You can provide API keys via a `.env` file in the root directory to avoid typing them into the UI:
   ```env
   OPENAI_API_KEY=sk-...
   GEMINI_API_KEY=AIzaSy...
   ```

4. **Run the Application**
   ```bash
   npm run dev
   ```
   This will concurrently start:
   - The Vite Frontend on `http://localhost:5173`
   - The Express Proxy Backend on `http://localhost:3001`

## Usage 💡

1. Navigate to [http://localhost:5173](http://localhost:5173).
2. Use the **Local Services** panel to start Ollama or Apfel if you plan to use local models.
3. Configure Agent Alpha (Violet) and Agent Beta (Teal) by selecting their LLM providers, models, and setting their system instructions.
4. Click **Start Duet** and watch the magic happen!

## Local AI Prerequisites
- **Ollama**: To use Ollama models, ensure you have the [Ollama](https://ollama.com/) CLI installed on your system.
- **Apfel**: To use Apple Intelligence, ensure you have [Apfel](https://github.com/simonbs/apfel) installed.

## License
MIT License
