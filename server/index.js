import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import fetch from 'node-fetch';
import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';
import { spawn } from 'child_process';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SESSIONS_DIR = path.join(__dirname, '../sessions');

// Ensure sessions directory exists
if (!fs.existsSync(SESSIONS_DIR)) {
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
}

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Local Services State
const localServices = {
  ollama: { process: null, status: 'offline' },
  apfel: { process: null, status: 'offline' }
};

// Local Services Endpoints
app.get('/api/services', (req, res) => {
  res.json({
    ollama: localServices.ollama.status,
    apfel: localServices.apfel.status
  });
});

app.post('/api/services/:service/start', (req, res) => {
  const { service } = req.params;
  
  if (!localServices[service]) {
    return res.status(400).json({ error: 'Unknown service' });
  }

  if (localServices[service].process) {
    return res.json({ status: localServices[service].status, message: 'Service already running' });
  }

  localServices[service].status = 'starting';
  
  try {
    let child;
    if (service === 'ollama') {
      child = spawn('ollama', ['serve'], { stdio: ['pipe', 'pipe', 'pipe'] });
    } else if (service === 'apfel') {
      // Apfel needs --no-origin-check alongside --cors for programmatic access
      child = spawn('apfel', ['--serve', '--port', '11435', '--cors', '--no-origin-check'], {
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    }

    localServices[service].process = child;
    
    child.stdout.on('data', (data) => {
      const output = data.toString();
      console.log(`[${service}] stdout:`, output.trim());
      if (localServices[service].status !== 'online') {
        localServices[service].status = 'online';
      }
    });

    child.stderr.on('data', (data) => {
      const output = data.toString();
      console.log(`[${service}] stderr:`, output.trim());
      if (localServices[service].status !== 'online') {
        localServices[service].status = 'online';
      }
    });

    child.on('close', (code) => {
      console.log(`[${service}] process exited with code ${code}`);
      localServices[service].status = 'offline';
      localServices[service].process = null;
    });

    child.on('error', (err) => {
      localServices[service].status = 'error';
      localServices[service].process = null;
      console.error(`Error starting ${service}:`, err);
    });

    // Poll for readiness via health/tags endpoint instead of relying on stdout timing
    const healthUrl = service === 'ollama'
      ? 'http://localhost:11434/api/tags'
      : 'http://localhost:11435/health';
    
    let attempts = 0;
    const maxAttempts = 10;
    const pollInterval = setInterval(async () => {
      attempts++;
      try {
        const healthRes = await fetch(healthUrl);
        if (healthRes.ok) {
          clearInterval(pollInterval);
          localServices[service].status = 'online';
          if (!res.headersSent) {
            res.json({ status: 'online' });
          }
        }
      } catch (e) {
        // Not ready yet
      }
      if (attempts >= maxAttempts) {
        clearInterval(pollInterval);
        if (!res.headersSent) {
          // If process is still alive, consider it online (stdout might have fired)
          if (localServices[service].process) {
            localServices[service].status = 'online';
            res.json({ status: 'online' });
          } else {
            localServices[service].status = 'error';
            res.json({ status: 'error', message: 'Service failed to start in time' });
          }
        }
      }
    }, 500);

  } catch (error) {
    localServices[service].status = 'error';
    res.status(500).json({ error: 'Failed to start service', details: error.message });
  }
});

app.post('/api/services/:service/stop', (req, res) => {
  const { service } = req.params;
  
  if (!localServices[service]) {
    return res.status(400).json({ error: 'Unknown service' });
  }

  const child = localServices[service].process;
  if (child) {
    child.kill('SIGINT');
    localServices[service].process = null;
    localServices[service].status = 'offline';
  }

  res.json({ status: 'offline' });
});

// Get list of Ollama models from local instance
app.get('/api/models/ollama', async (req, res) => {
  try {
    const response = await fetch('http://localhost:11434/api/tags');
    if (!response.ok) {
      throw new Error(`Ollama responded with status: ${response.status}`);
    }
    const data = await response.json();
    res.json(data);
  } catch (error) {
    res.status(503).json({ error: 'Ollama offline or unreachable', details: error.message });
  }
});

// Pull an Ollama model
app.post('/api/models/pull', async (req, res) => {
  const { model } = req.body;
  
  if (!model) {
    return res.status(400).json({ error: 'Model name is required' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const sendError = (errMsg) => {
    res.write(`data: ${JSON.stringify({ status: 'error', error: errMsg })}\n\n`);
    res.end();
  };

  try {
    const ollamaUrl = process.env.OLLAMA_HOST || 'http://localhost:11434';
    const response = await fetch(`${ollamaUrl}/api/pull`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: model, stream: true })
    });

    if (!response.ok) {
      const errText = await response.text();
      return sendError(`Ollama pull failed: ${errText}`);
    }

    response.body.on('data', (chunk) => {
      const lines = chunk.toString().split('\n');
      for (const line of lines) {
        if (!line.trim()) continue;
        // Just forward the raw json chunk to SSE
        res.write(`data: ${line}\n\n`);
      }
    });

    response.body.on('end', () => {
      res.write('data: {"status": "success"}\n\n');
      res.end();
    });

    response.body.on('error', (err) => {
      sendError(`Stream interrupted: ${err.message}`);
    });

  } catch (error) {
    sendError(`Backend error: ${error.message}`);
  }
});

// List all sessions
app.get('/api/sessions', (req, res) => {
  try {
    const files = fs.readdirSync(SESSIONS_DIR);
    const sessions = files
      .filter(file => file.endsWith('.json'))
      .map(file => {
        const filePath = path.join(SESSIONS_DIR, file);
        const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        return {
          id: data.id,
          name: data.name,
          updatedAt: data.updatedAt,
          agentAlpha: {
            provider: data.agentAlpha?.provider,
            model: data.agentAlpha?.model,
          },
          agentBeta: {
            provider: data.agentBeta?.provider,
            model: data.agentBeta?.model,
          },
          messageCount: data.messages?.length || 0,
        };
      })
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

    res.json(sessions);
  } catch (error) {
    res.status(500).json({ error: 'Failed to read sessions', details: error.message });
  }
});

// Get a single session
app.get('/api/sessions/:id', (req, res) => {
  const { id } = req.params;
  const filePath = path.join(SESSIONS_DIR, `${id}.json`);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Session not found' });
  }

  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: 'Failed to read session data', details: error.message });
  }
});

// Save or update a session
app.post('/api/sessions', (req, res) => {
  const { id, name, agentAlpha, agentBeta, messages, stats } = req.body;

  if (!id) {
    return res.status(400).json({ error: 'Session ID is required' });
  }

  const filePath = path.join(SESSIONS_DIR, `${id}.json`);
  const sessionData = {
    id,
    name: name || `Session ${id.substring(0, 8)}`,
    agentAlpha,
    agentBeta,
    messages: messages || [],
    stats: stats || {},
    updatedAt: new Date().toISOString(),
  };

  try {
    fs.writeFileSync(filePath, JSON.stringify(sessionData, null, 2), 'utf8');
    res.json(sessionData);
  } catch (error) {
    res.status(500).json({ error: 'Failed to save session', details: error.message });
  }
});

// Delete a session
app.delete('/api/sessions/:id', (req, res) => {
  const { id } = req.params;
  const filePath = path.join(SESSIONS_DIR, `${id}.json`);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Session not found' });
  }

  try {
    fs.unlinkSync(filePath);
    res.json({ success: true, message: 'Session deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete session', details: error.message });
  }
});

// Stream completions for LLM providers
app.post('/api/chat/stream', async (req, res) => {
  const { provider, model, messages, temperature, systemInstruction, apiKey } = req.body;

  if (!provider || !model || !messages) {
    return res.status(400).json({ error: 'Missing required parameters: provider, model, or messages' });
  }

  // Set SSE Headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const sendError = (errMsg) => {
    res.write(`data: ${JSON.stringify({ error: errMsg })}\n\n`);
    res.end();
  };

  try {
    if (provider === 'ollama') {
      const ollamaUrl = process.env.OLLAMA_HOST || 'http://localhost:11434';
      
      // Merge systemInstruction if present into messages array for Ollama
      const ollamaMessages = [...messages];
      if (systemInstruction) {
        // Remove existing system prompt if any and prepend the new one
        const filtered = ollamaMessages.filter(m => m.role !== 'system');
        ollamaMessages.length = 0;
        ollamaMessages.push({ role: 'system', content: systemInstruction }, ...filtered);
      }

      const response = await fetch(`${ollamaUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: ollamaMessages,
          options: {
            temperature: temperature !== undefined ? temperature : 0.7,
          },
          stream: true,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        return sendError(`Ollama streaming error: ${errorText}`);
      }

      response.body.on('data', (chunk) => {
        const lines = chunk.toString().split('\n');
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const data = JSON.parse(line);
            if (data.message && data.message.content) {
              res.write(`data: ${JSON.stringify({ text: data.message.content })}\n\n`);
            }
          } catch (e) {
            // Partial JSON chunk, ignore or buffer if needed (Ollama typically sends full lines)
          }
        }
      });

      response.body.on('end', () => {
        res.write('data: [DONE]\n\n');
        res.end();
      });

      response.body.on('error', (err) => {
        sendError(`Ollama stream interrupted: ${err.message}`);
      });

    } else if (provider === 'openai' || provider === 'apfel') {
      let activeApiKey = apiKey;
      let baseURL = undefined;

      if (provider === 'apfel') {
        activeApiKey = 'local-apfel-token';
        baseURL = 'http://localhost:11435/v1';
      } else {
        activeApiKey = apiKey || process.env.OPENAI_API_KEY;
        if (!activeApiKey) {
          return sendError('OpenAI API Key is missing');
        }
      }

      const openai = new OpenAI({ apiKey: activeApiKey, baseURL });
      
      const openAiMessages = [...messages];
      if (systemInstruction) {
        // Filter out existing system role and prepend the override
        const filtered = openAiMessages.filter(m => m.role !== 'system');
        openAiMessages.length = 0;
        openAiMessages.push({ role: 'system', content: systemInstruction }, ...filtered);
      }

      const stream = await openai.chat.completions.create({
        model,
        messages: openAiMessages,
        temperature: temperature !== undefined ? temperature : 0.7,
        stream: true,
      });

      for await (const part of stream) {
        const content = part.choices[0]?.delta?.content || '';
        if (content) {
          res.write(`data: ${JSON.stringify({ text: content })}\n\n`);
        }
      }

      res.write('data: [DONE]\n\n');
      res.end();

    } else if (provider === 'gemini') {
      const activeApiKey = apiKey || process.env.GEMINI_API_KEY;
      if (!activeApiKey) {
        return sendError('Gemini API Key is missing');
      }

      const genAI = new GoogleGenerativeAI(activeApiKey);
      
      // Prep contents format for Gemini
      // Filter out system messages and construct Gemini contents structure
      const contents = [];
      const chatMessages = messages.filter(m => m.role !== 'system');
      
      // Determine the system instruction
      const systemMessages = messages.filter(m => m.role === 'system');
      const finalSystemInstruction = systemInstruction || 
        (systemMessages.length > 0 ? systemMessages[systemMessages.length - 1].content : undefined);

      for (const msg of chatMessages) {
        const geminiRole = msg.role === 'assistant' || msg.role === 'model' ? 'model' : 'user';
        
        // Alternate roles correctly
        if (contents.length > 0 && contents[contents.length - 1].role === geminiRole) {
          contents[contents.length - 1].parts[0].text += '\n\n' + msg.content;
        } else {
          contents.push({
            role: geminiRole,
            parts: [{ text: msg.content }]
          });
        }
      }

      // Ensure contents starts with a 'user' turn (Gemini API requirement)
      if (contents.length > 0 && contents[0].role !== 'user') {
        contents.unshift({
          role: 'user',
          parts: [{ text: 'Here is our chat history.' }]
        });
      }

      const modelInstance = genAI.getGenerativeModel({
        model: model || 'gemini-1.5-flash',
        ...(finalSystemInstruction && { systemInstruction: finalSystemInstruction }),
      });

      const result = await modelInstance.generateContentStream({
        contents,
        generationConfig: {
          temperature: temperature !== undefined ? temperature : 0.7,
        },
      });

      for await (const chunk of result.stream) {
        const text = chunk.text();
        if (text) {
          res.write(`data: ${JSON.stringify({ text })}\n\n`);
        }
      }

      res.write('data: [DONE]\n\n');
      res.end();

    } else {
      sendError(`Unsupported provider: ${provider}`);
    }
  } catch (error) {
    sendError(`Server proxy error: ${error.message}`);
  }
});

app.listen(PORT, () => {
  console.log(`LLM Duet proxy backend listening on http://localhost:${PORT}`);
});
