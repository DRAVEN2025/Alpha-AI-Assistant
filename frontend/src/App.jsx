import React, { useState, useRef, useEffect } from 'react';
import { 
  Send, 
  User, 
  Shield, 
  Trash2, 
  Copy, 
  Loader2, 
  AlertCircle, 
  Square 
} from 'lucide-react';

const App = () => {
  const [messages, setMessages] = useState([
    { 
      id: 1, 
      role: 'assistant',
      content: "Hello! I'm Alpha, your local AI assistant powered by Ollama. I'm ready to help you!", 
      sender: 'ai', 
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      type: 'text'
    }
  ]);
  
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('checking');
  const messagesEndRef = useRef(null);
  const abortControllerRef = useRef(null);

  const CUSTOM_MODEL = 'Alpha:latest';
  const API_BASE_URL = 'http://localhost:5000/api';

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
    checkConnection();
  }, [messages]);

  const checkConnection = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/health`);
      const data = await response.json();
      
      if (data.status === 'online') {
        setConnectionStatus('connected');
      } else if (data.status === 'offline') {
        setConnectionStatus('ollama_offline');
      } else {
        setConnectionStatus('disconnected');
      }
    } catch (error) {
      setConnectionStatus('disconnected');
      console.error('Backend connection error:', error);
    }
  };

  const handleSend = async () => {
    if (input.trim() === '' || isLoading) return;
    
    const userMessage = {
      id: messages.length + 1,
      role: 'user',
      content: input,
      sender: 'user',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      type: 'text'
    };
    
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);
    setIsStreaming(true);
    
    const chatMessages = messages
      .filter(m => m.role === 'user' || m.role === 'assistant')
      .map(m => ({
        role: m.role,
        content: m.content
      }));
    
    chatMessages.push({
      role: 'user',
      content: input
    });
    
    abortControllerRef.current = new AbortController();
    
    try {
      const response = await fetch(`${API_BASE_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: CUSTOM_MODEL,
          messages: chatMessages,
          stream: true
        }),
        signal: abortControllerRef.current.signal
      });
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Backend error: ${response.status} - ${errorText}`);
      }
      
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let accumulatedContent = '';
      let aiMessageId = messages.length + 2;
      
      const aiMessage = {
        id: aiMessageId,
        role: 'assistant',
        content: '',
        sender: 'ai',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        type: 'text'
      };
      
      setMessages(prev => [...prev, aiMessage]);
      
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.substring(6);
            
            if (data === '[DONE]') {
              setIsStreaming(false);
              continue;
            }
            
            try {
              const parsed = JSON.parse(data);
              
              if (parsed.error) {
                setMessages(prev => prev.map(msg => 
                  msg.id === aiMessageId 
                    ? { 
                        ...msg, 
                        content: `Error: ${parsed.error}`,
                      } 
                    : msg
                ));
                setIsStreaming(false);
                break;
              }
              
              if (parsed.message && parsed.message.content) {
                accumulatedContent += parsed.message.content;
                
                setMessages(prev => prev.map(msg => 
                  msg.id === aiMessageId 
                    ? { 
                        ...msg, 
                        content: accumulatedContent,
                      } 
                    : msg
                ));
              } else if (parsed.content) {
                accumulatedContent += parsed.content;
                
                setMessages(prev => prev.map(msg => 
                  msg.id === aiMessageId 
                    ? { 
                        ...msg, 
                        content: accumulatedContent,
                      } 
                    : msg
                ));
              }
              
            } catch (e) {
              console.error('Error parsing SSE data:', e, 'Data:', data);
            }
          }
        }
      }
      
    } catch (error) {
      if (error.name === 'AbortError') {
        console.log('Request aborted');
        setMessages(prev => prev.map(msg => 
          msg.id === messages.length + 2 
            ? { 
                ...msg, 
                content: msg.content + '\n\n[Generation stopped]',
              } 
            : msg
        ));
      } else {
        console.error('Error:', error);
        const errorMessage = {
          id: messages.length + 2,
          role: 'assistant',
          content: `Error: ${error.message}`,
          sender: 'ai',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          type: 'text'
        };
        setMessages(prev => [...prev, errorMessage]);
      }
    } finally {
      setIsLoading(false);
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const stopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setIsLoading(false);
      setIsStreaming(false);
    }
  };

  const clearChat = () => {
    setMessages([{
      id: 1, 
      role: 'assistant',
      content: "Chat cleared! I'm Alpha, your local AI assistant. How can I help you today?", 
      sender: 'ai', 
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      type: 'text'
    }]);
  };

  const copyLastResponse = () => {
    const lastAiMessage = messages.filter(m => m.sender === 'ai').pop();
    if (lastAiMessage) {
      navigator.clipboard.writeText(lastAiMessage.content);
      alert('Copied to clipboard!');
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    alert('Copied to clipboard!');
  };

  const reconnectBackend = () => {
    setConnectionStatus('checking');
    setTimeout(() => checkConnection(), 1000);
  };

  const testBackendConnection = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/health`);
      const data = await response.json();
      console.log('Backend test:', data);
      
      if (data.status === 'online') {
        alert(`✓ Backend Test: ${data.service}\n✓ Ollama: Running\n✓ Custom Model: ${data.custom_model_exists ? 'Found' : 'Not Found'}\n📡 URL: ${data.ollama_url}`);
      } else if (data.status === 'partial') {
        alert(`⚠ Backend Test: ${data.service}\n${data.message || 'Partial connectivity'}`);
      } else {
        alert(`✗ Backend Test: ${data.service}\nError: ${data.error || 'Unknown error'}`);
      }
    } catch (error) {
      alert(`✗ Backend test failed: ${error.message}\n\nMake sure the Python backend is running on port 5000.`);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-950 text-white">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-gray-900/95 backdrop-blur-lg border-b border-gray-800">
        <div className="px-4 py-3">
          <div className="flex justify-between items-center">
            <div className="flex items-center space-x-3">
              <div className="p-2 bg-gradient-to-r from-blue-500 to-purple-600 rounded-lg shadow-lg">
                <Shield className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold bg-gradient-to-r from-blue-400 to-purple-400 bg-clip-text text-transparent">
                  Alpha AI Assistant
                </h1>
                <p className="text-xs opacity-75">Powered by Ollama & Custom Model</p>
              </div>
            </div>
            
            <div className="flex items-center space-x-3">
              <button
                onClick={testBackendConnection}
                className="text-xs px-3 py-1.5 rounded-lg bg-gradient-to-r from-blue-500/10 to-cyan-500/10 border border-blue-500/20 hover:border-blue-500/30 transition-colors"
              >
                Test Backend
              </button>
              
              <button
                onClick={reconnectBackend}
                className={`flex items-center space-x-2 px-3 py-1.5 rounded-full transition-all ${
                  connectionStatus === 'connected'
                    ? 'bg-gradient-to-r from-green-500/10 to-emerald-500/10 border border-green-500/20' 
                    : connectionStatus === 'ollama_offline'
                    ? 'bg-gradient-to-r from-yellow-500/10 to-amber-500/10 border border-yellow-500/20'
                    : 'bg-gradient-to-r from-red-500/10 to-pink-500/10 border border-red-500/20'
                }`}
                title="Click to check connection"
              >
                <div className={`h-2 w-2 rounded-full ${
                  connectionStatus === 'connected' ? 'bg-green-500 animate-pulse' :
                  connectionStatus === 'ollama_offline' ? 'bg-yellow-500' :
                  'bg-red-500'
                }`}></div>
                <span className="text-sm">
                  {connectionStatus === 'connected' ? 'Online' :
                   connectionStatus === 'ollama_offline' ? 'Ollama Offline' :
                   'Offline'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Connection Status Banner */}
      {connectionStatus === 'disconnected' && (
        <div className="bg-gradient-to-r from-red-900/50 to-pink-900/50 border-b border-red-700/50">
          <div className="px-4 py-2">
            <div className="flex items-center justify-center space-x-2">
              <AlertCircle className="h-4 w-4" />
              <span className="text-sm">Backend server is offline. Please run the Python backend on port 5000.</span>
              <button 
                onClick={reconnectBackend}
                className="text-sm underline hover:opacity-80 transition-opacity"
              >
                Retry
              </button>
            </div>
          </div>
        </div>
      )}

      {connectionStatus === 'ollama_offline' && (
        <div className="bg-gradient-to-r from-yellow-900/50 to-amber-900/50 border-b border-yellow-700/50">
          <div className="px-4 py-2">
            <div className="flex items-center justify-center space-x-2">
              <AlertCircle className="h-4 w-4" />
              <span className="text-sm">Ollama is not running. Please start Ollama with `ollama serve` in a terminal.</span>
              <button 
                onClick={reconnectBackend}
                className="text-sm underline hover:opacity-80 transition-opacity"
              >
                Retry
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex h-[calc(100vh-4rem)]">
        {/* Main Chat Area */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Chat Header */}
          <div className="p-4 border-b border-gray-800 bg-gray-900/50 flex-shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-gray-800">
                  <Shield className="h-5 w-5 text-blue-500" />
                </div>
                <div>
                  <h2 className="font-semibold">Alpha AI Chat</h2>
                  <div className="flex items-center gap-2 text-sm opacity-75">
                    <div className={`h-2 w-2 rounded-full ${
                      connectionStatus === 'connected' ? 'bg-green-500 animate-pulse' :
                      connectionStatus === 'ollama_offline' ? 'bg-yellow-500' :
                      'bg-red-500'
                    }`}></div>
                    <span>
                      Model: {CUSTOM_MODEL}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <button
                  onClick={clearChat}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gradient-to-r from-red-500/10 to-pink-500/10 border border-red-500/20 hover:border-red-500/30 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                  <span className="text-sm">Clear Chat</span>
                </button>
                <button
                  onClick={copyLastResponse}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gradient-to-r from-blue-500/10 to-cyan-500/10 border border-blue-500/20 hover:border-blue-500/30 transition-colors"
                >
                  <Copy className="h-4 w-4" />
                  <span className="text-sm">Copy Last</span>
                </button>
              </div>
            </div>
          </div>

          {/* Messages Container */}
          <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
            <div className="max-w-4xl mx-auto space-y-4">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex gap-3 ${message.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {message.sender === 'ai' && (
                    <div className="flex-shrink-0 mt-2">
                      <div className="p-2 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full shadow-lg">
                        <Shield className="h-6 w-6" />
                      </div>
                    </div>
                  )}
                  
                  <div className={`flex-1 ${message.sender === 'user' ? 'flex justify-end' : 'flex'}`}>
                    <div className={`max-w-[85%] ${message.sender === 'user' ? 'order-first' : ''}`}>
                      <div className={`rounded-2xl p-4 shadow-md ${
                        message.sender === 'user'
                          ? 'bg-gradient-to-r from-blue-600 to-blue-700 text-white'
                          : 'bg-gray-800/80'
                      }`}>
                        <p className="whitespace-pre-wrap leading-relaxed">{message.content}</p>
                      </div>
                      <div className="flex items-center justify-between px-1 mt-1">
                        <span className="text-xs opacity-60">
                          {message.time} • {message.sender === 'ai' ? 'Alpha AI' : 'You'}
                        </span>
                        <div className="flex items-center gap-2">
                          <button 
                            onClick={() => copyToClipboard(message.content)}
                            className="text-xs hover:opacity-75 transition-opacity p-1"
                          >
                            Copy
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {message.sender === 'user' && (
                    <div className="flex-shrink-0 mt-2">
                      <div className="p-2 rounded-full bg-gray-800 shadow-lg">
                        <User className="h-6 w-6" />
                      </div>
                    </div>
                  )}
                </div>
              ))}
              
              {isLoading && (
                <div className="flex gap-3">
                  <div className="flex-shrink-0 mt-2">
                    <div className="p-2 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full shadow-lg">
                      <Shield className="h-6 w-6" />
                    </div>
                  </div>
                  <div className="max-w-[85%]">
                    <div className="rounded-2xl p-4 shadow-md bg-gray-800/80">
                      <div className="flex items-center space-x-2">
                        <div className="h-2 w-2 bg-blue-500 rounded-full animate-pulse"></div>
                        <div className="h-2 w-2 bg-purple-500 rounded-full animate-pulse delay-100"></div>
                        <div className="h-2 w-2 bg-blue-500 rounded-full animate-pulse delay-200"></div>
                        <span className="text-sm opacity-75 ml-2">Alpha is thinking...</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Input Area */}
          <div className="p-4 border-t border-gray-800 bg-gray-900/50 flex-shrink-0">
            <div className="max-w-4xl mx-auto">
              <div className="relative">
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyPress}
                  placeholder="Ask Alpha anything... (Press Enter to send, Shift+Enter for new line)"
                  disabled={isLoading || connectionStatus !== 'connected'}
                  className="w-full p-4 pr-12 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none transition-all custom-scrollbar bg-gray-800 border border-gray-700 placeholder-gray-400"
                  rows="3"
                />
                
                {/* Send/Stop Button */}
                <button
                  onClick={isStreaming ? stopGeneration : handleSend}
                  disabled={(!input.trim() && !isStreaming) || connectionStatus !== 'connected'}
                  className={`absolute right-3 bottom-3 p-2 rounded-lg transition-all ${
                    (input.trim() || isStreaming) && connectionStatus === 'connected'
                      ? isStreaming
                        ? 'bg-gradient-to-r from-red-500/20 to-red-600/20 text-red-400 hover:from-red-500/30 hover:to-red-600/30 border border-red-500/30 hover:border-red-500/50' 
                        : 'bg-gradient-to-r from-blue-500 to-purple-600 hover:opacity-90 text-white shadow-md'
                      : 'opacity-50 cursor-not-allowed bg-gray-600'
                  }`}
                  aria-label={isStreaming ? "Stop generation" : "Send message"}
                  title={isStreaming ? "Stop generation" : "Send message"}
                >
                  {isLoading ? (
                    isStreaming ? (
                      <Square className="h-5 w-5" />
                    ) : (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    )
                  ) : (
                    <Send className="h-5 w-5" />
                  )}
                </button>
              </div>
              <div className="flex justify-between items-center mt-3 text-sm">
                <div className="flex items-center gap-4">
                  <span className="opacity-75">Press Enter to send</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default App;