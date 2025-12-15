from flask import Flask, request, Response, jsonify
from flask_cors import CORS
import requests
import json
import socket
import time

app = Flask(__name__)
CORS(app, origins=["http://localhost:5173"])

OLLAMA_URLS = [
    "http://127.0.0.1:11434",
    "http://localhost:11434",
    "http://0.0.0.0:11434"
]

def test_ollama_connection():
    """Test which Ollama URL works"""
    for url in OLLAMA_URLS:
        try:
            print(f"Testing connection to: {url}")
            response = requests.get(f"{url}/api/tags", timeout=3)
            if response.status_code == 200:
                print(f"✓ Connected to Ollama at: {url}")
                return url
        except Exception as e:
            print(f"  ✗ {type(e).__name__}: {str(e)[:50]}")
            continue
    return None

@app.route('/api/chat', methods=['POST'])
def chat():
    """
    Main streaming endpoint that proxies requests to Ollama
    """
    try:
        data = request.json
        
        model = data.get('model', 'Alpha:latest')
        messages = data.get('messages', [])
        stream = data.get('stream', True)
        
        ollama_base_url = test_ollama_connection()
        if not ollama_base_url:
            return jsonify({
                'success': False,
                'error': 'Python cannot connect to Ollama. This is a Windows Firewall issue. Allow Python through firewall or run as Administrator.'
            }), 503
        
        ollama_url = f"{ollama_base_url}/api/chat"
        ollama_payload = {
            "model": model,
            "messages": messages,
            "stream": stream
        }
        
        print(f"Forwarding to Ollama at: {ollama_url}")
        
        def generate():
            """Stream response from Ollama to frontend"""
            try:
                response = requests.post(
                    ollama_url,
                    json=ollama_payload,
                    stream=True,
                    timeout=None
                )
                
                if response.status_code != 200:
                    error_msg = f"Ollama returned status {response.status_code}"
                    print(f"Ollama API error: {error_msg}")
                    yield f"data: {json.dumps({'error': error_msg})}\n\n"
                    yield "data: [DONE]\n\n"
                    return
                
                print("✓ Connected to Ollama, streaming...")
                
                for line in response.iter_lines():
                    if line:
                        decoded_line = line.decode('utf-8')
                        yield f"data: {decoded_line}\n\n"
                
                yield "data: [DONE]\n\n"
                
            except requests.exceptions.ConnectionError as e:
                error_msg = f"Python cannot connect to Ollama: {str(e)}"
                print(f"Connection error: {str(e)}")
                yield f"data: {json.dumps({'error': error_msg})}\n\n"
                yield "data: [DONE]\n\n"
            except Exception as e:
                error_msg = f"Error: {str(e)}"
                print(f"Error: {str(e)}")
                yield f"data: {json.dumps({'error': error_msg})}\n\n"
                yield "data: [DONE]\n\n"
        
        return Response(generate(), mimetype='text/event-stream')
        
    except Exception as e:
        print(f"Exception in chat endpoint: {str(e)}")
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/health', methods=['GET'])
def health_check():
    """Health check endpoint"""
    try:
        ollama_base_url = test_ollama_connection()
        
        if ollama_base_url:
            response = requests.get(f"{ollama_base_url}/api/tags", timeout=3)
            if response.status_code == 200:
                models_data = response.json()
                models_list = models_data.get('models', [])
                
                has_alpha_model = any(model.get('name') == 'Alpha:latest' for model in models_list)
                
                return jsonify({
                    'status': 'online',
                    'service': 'Alpha AI Backend',
                    'ollama_running': True,
                    'python_can_connect': True,
                    'ollama_url': ollama_base_url,
                    'custom_model_exists': has_alpha_model,
                    'custom_model': 'Alpha:latest',
                    'available_models': [model.get('name', 'unknown') for model in models_list],
                    'note': 'Python can connect to Ollama - System is fully functional'
                })
            else:
                return jsonify({
                    'status': 'partial',
                    'service': 'Alpha AI Backend',
                    'ollama_running': True,
                    'python_can_connect': True,
                    'message': f'Ollama responded with status {response.status_code}'
                })
        else:
            return jsonify({
                'status': 'partial',
                'service': 'Alpha AI Backend',
                'ollama_running': True,
                'python_can_connect': False,
                'message': 'Ollama is running but Python cannot connect (Windows Firewall issue)',
                'fix': 'Run PowerShell as Admin: New-NetFirewallRule -DisplayName "Python" -Direction Outbound -Protocol TCP -RemotePort 11434 -RemoteAddress 127.0.0.1 -Action Allow'
            })
            
    except Exception as e:
        return jsonify({
            'status': 'error',
            'service': 'Alpha AI Backend',
            'error': str(e)
        })

@app.route('/api/firewall-test', methods=['GET'])
def firewall_test():
    """Test if Python can make outbound connections"""
    results = {}
    
    test_urls = [
        ("127.0.0.1:11434", "http://127.0.0.1:11434/api/tags"),
        ("google.com", "http://google.com"),
        ("localhost:11434", "http://localhost:11434/api/tags")
    ]
    
    for name, url in test_urls:
        try:
            start = time.time()
            response = requests.get(url, timeout=5)
            latency = round((time.time() - start) * 1000, 2)
            results[name] = {
                'status': 'connected',
                'latency_ms': latency,
                'status_code': response.status_code
            }
        except requests.exceptions.ConnectionError:
            results[name] = {'status': 'connection_refused'}
        except requests.exceptions.Timeout:
            results[name] = {'status': 'timeout'}
        except Exception as e:
            results[name] = {'status': f'error: {str(e)[:50]}'}
    
    return jsonify({
        'success': True,
        'firewall_test': results,
        'diagnosis': 'If 127.0.0.1 fails but google.com works: Windows Firewall blocking Python',
        'solution': 'Allow Python through Windows Firewall or run Python as Administrator'
    })

@app.route('/api/test', methods=['GET'])
def test_endpoint():
    """Simple test endpoint for frontend"""
    return jsonify({
        'success': True,
        'message': 'Backend is working!',
        'service': 'Alpha AI Backend',
        'timestamp': time.time(),
        'endpoints': {
            'chat': '/api/chat (POST)',
            'health': '/api/health (GET)',
            'firewall_test': '/api/firewall-test (GET)',
            'quick_fix': '/api/quick-fix (GET)'
        }
    })

@app.route('/api/quick-fix', methods=['GET'])
def quick_fix():
    """Provide quick fix instructions"""
    return jsonify({
        'quick_fixes': [
            '1. Run Python backend as Administrator',
            '2. Temporarily disable Windows Firewall',
            '3. Allow Python through firewall with PowerShell:',
            '   New-NetFirewallRule -DisplayName "Python" -Direction Outbound -Protocol TCP -RemotePort 11434 -RemoteAddress 127.0.0.1 -Action Allow'
        ],
        'test_urls': {
            'ollama_direct': 'http://127.0.0.1:11434/api/tags',
            'backend_health': 'http://localhost:5000/api/health',
            'firewall_test': 'http://localhost:5000/api/firewall-test'
        }
    })

if __name__ == '__main__':
    print("=" * 70)
    print("Alpha AI BACKEND - FIREWALL FIX VERSION")
    print("=" * 70)
    
    print("\nTesting Ollama connections...")
    ollama_url = test_ollama_connection()
    
    if ollama_url:
        print(f"✓ Python can connect to Ollama at: {ollama_url}")
        print("✓ System should work correctly!")
    else:
        print("✗ Python CANNOT connect to Ollama (Windows Firewall issue)")
        print("\nQUICK FIX:")
        print("1. Close this window")
        print("2. Right-click on Command Prompt or PowerShell")
        print("3. Select 'Run as administrator'")
        print("4. Navigate to: cd C:\\xampp\\htdocs\\AI-Alpha\\backend\\AI")
        print("5. Run: python app.py")
        print("\nOr run this PowerShell command as Admin:")
        print('New-NetFirewallRule -DisplayName "Python" -Direction Outbound -Protocol TCP -RemotePort 11434 -RemoteAddress 127.0.0.1 -Action Allow')
    
    print(f"\n✓ Backend: http://localhost:5000")
    print(f"✓ Frontend: http://localhost:5173")
    print("\nDiagnostic endpoints:")
    print("  http://localhost:5000/api/health")
    print("  http://localhost:5000/api/firewall-test")
    print("  http://localhost:5000/api/quick-fix")
    print("\n" + "=" * 70)
    
    app.run(debug=True, port=5000, threaded=True)