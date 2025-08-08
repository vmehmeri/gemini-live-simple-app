# Copyright 2025 Google LLC
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

import os
import json
import asyncio
import base64
import warnings
import re

from pathlib import Path
from dotenv import load_dotenv

from google.genai.types import (
    Part,
    Content,
    Blob,
)

from google.adk.runners import InMemoryRunner
from google.adk.agents import LiveRequestQueue
from google.adk.agents.run_config import RunConfig

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

from adk_live_agent.agent import root_agent

warnings.filterwarnings("ignore", category=UserWarning, module="pydantic")

#
# ADK Streaming
#

# Load Gemini API Key
load_dotenv()

APP_NAME = "ADK Streaming example"

# Global connection tracking
active_connections = set()
MAX_CONNECTIONS = 1


def extract_search_results(tool_output):
    """Extract structured search results from Google Search tool output"""
    
    if not tool_output:
        return None
    
    # Try to parse the tool output as JSON first
    if isinstance(tool_output, str):
        try:
            parsed_output = json.loads(tool_output)
            if isinstance(parsed_output, dict) and 'results' in parsed_output:
                return parsed_output
        except json.JSONDecodeError:
            pass
    
    # If it's already a dict, check if it has the expected structure
    if isinstance(tool_output, dict):
        if 'results' in tool_output:
            return tool_output
        # If it has search results in a different format, try to extract them
        if 'search_results' in tool_output:
            return {'results': tool_output['search_results']}
        # Check for other possible keys
        for key in ['items', 'organic_results', 'web_results', 'searches']:
            if key in tool_output:
                return {'results': tool_output[key]}
    
    # If the output is plain text, try to parse search results from it
    if isinstance(tool_output, str):
        
        # Create a simple test result if the text mentions search
        if 'search' in tool_output.lower() or 'google' in tool_output.lower():
            return {
                'results': [{
                    'title': 'Google Search Result (parsed from text)',
                    'url': 'https://example.com',
                    'snippet': tool_output[:200] + '...' if len(tool_output) > 200 else tool_output
                }]
            }
        
        results = []
        # Pattern to match search result entries
        # This is a simplified parser - the actual format may vary
        lines = tool_output.split('\n')
        current_result = {}
        
        for line in lines:
            line = line.strip()
            if not line:
                if current_result and 'title' in current_result:
                    results.append(current_result)
                    current_result = {}
                continue
            
            # Try to detect title, URL, and snippet patterns
            if line.startswith('Title:') or (not current_result and len(line) < 200):
                current_result['title'] = line.replace('Title:', '').strip()
            elif line.startswith('URL:') or (line.startswith('http') and len(line) < 200):
                current_result['url'] = line.replace('URL:', '').strip()
            elif line.startswith('Snippet:') or ('title' in current_result and 'url' in current_result):
                current_result['snippet'] = line.replace('Snippet:', '').strip()
        
        # Add the last result if valid
        if current_result and 'title' in current_result:
            results.append(current_result)
        
        if results:
            return {'results': results}
    
    return None


async def start_agent_session(user_id, is_audio=False):
    """Starts an agent session"""

    # Create a Runner
    runner = InMemoryRunner(
        app_name=APP_NAME,
        agent=root_agent,
    )

    # Create a Session
    session = await runner.session_service.create_session(
        app_name=APP_NAME,
        user_id=user_id,  # Replace with actual user ID
    )

    # Set response modality
    modality = "AUDIO" if is_audio else "TEXT"
    run_config = RunConfig(response_modalities=[modality])

    # Create a LiveRequestQueue for this session
    live_request_queue = LiveRequestQueue()

    # Start agent session
    live_events = runner.run_live(
        session=session,
        live_request_queue=live_request_queue,
        run_config=run_config,
    )
    return live_events, live_request_queue


async def agent_to_client_messaging(websocket, live_events):
    """Agent to client communication"""
    try:
        async for event in live_events:

            # If the turn complete or interrupted, send it
            if event.turn_complete or event.interrupted:
                message = {
                    "turn_complete": event.turn_complete,
                    "interrupted": event.interrupted,
                }
                await websocket.send_text(json.dumps(message))
                print(f"[AGENT TO CLIENT]: {message}")
                continue

            # Check for tool use events (like Google Search)
            # Try different possible tool event structures
            tool_event = None
            if hasattr(event, 'tool_use') and event.tool_use:
                tool_event = event.tool_use
            elif hasattr(event, 'tool_call') and event.tool_call:
                tool_event = event.tool_call
            elif hasattr(event, 'function_call') and event.function_call:
                tool_event = event.function_call
            
            if tool_event:
                
                # Check for Google Search tool
                tool_name = None
                if hasattr(tool_event, 'name'):
                    tool_name = tool_event.name
                elif hasattr(tool_event, 'function') and hasattr(tool_event.function, 'name'):
                    tool_name = tool_event.function.name
                
                
                if tool_name and 'google_search' in tool_name.lower():
                    # Try to get tool output
                    output = None
                    if hasattr(tool_event, 'output'):
                        output = tool_event.output
                    elif hasattr(tool_event, 'result'):
                        output = tool_event.result
                    elif hasattr(tool_event, 'response'):
                        output = tool_event.response
                    
                    print(f"[DEBUG] Tool output: {output}")
                    
                    if output:
                        search_results = extract_search_results(output)
                        if search_results:
                            message = {
                                "mime_type": "application/search-results",
                                "data": search_results
                            }
                            await websocket.send_text(json.dumps(message))
                            print(f"[AGENT TO CLIENT]: Google search results: {len(search_results.get('results', []))} results")
                        continue

            # Read the Content and its first Part
            part: Part = (
                event.content and event.content.parts and event.content.parts[0]
            )
            if not part:
                continue

            # If it's audio, send Base64 encoded audio data
            is_audio = part.inline_data and part.inline_data.mime_type.startswith("audio/pcm")
            if is_audio:
                audio_data = part.inline_data and part.inline_data.data
                if audio_data:
                    message = {
                        "mime_type": "audio/pcm",
                        "data": base64.b64encode(audio_data).decode("ascii")
                    }
                    await websocket.send_text(json.dumps(message))
                    print(f"[AGENT TO CLIENT]: audio/pcm: {len(audio_data)} bytes.")
                    continue

            # If it's text and a parial text, send it
            if part.text and event.partial:
                message = {
                    "mime_type": "text/plain",
                    "data": part.text
                }
                await websocket.send_text(json.dumps(message))
                print(f"[AGENT TO CLIENT]: text/plain: {message}")
    except WebSocketDisconnect:
        print("Client disconnected from agent_to_client_messaging")
    except Exception as e:
        print(f"Error in agent_to_client_messaging: {e}")


async def client_to_agent_messaging(websocket, live_request_queue):
    """Client to agent communication"""
    try:
        while True:
            # Decode JSON message
            message_json = await websocket.receive_text()
            message = json.loads(message_json)
            mime_type = message["mime_type"]
            data = message["data"]

            # Send the message to the agent
            if mime_type == "text/plain":
                # Send a text message
                content = Content(role="user", parts=[Part.from_text(text=data)])
                live_request_queue.send_content(content=content)
                print(f"[CLIENT TO AGENT]: {data}")
            elif mime_type == "audio/pcm":
                # Send an audio data
                decoded_data = base64.b64decode(data)
                live_request_queue.send_realtime(Blob(data=decoded_data, mime_type=mime_type))
            else:
                raise ValueError(f"Mime type not supported: {mime_type}")
    except WebSocketDisconnect:
        print("Client disconnected from client_to_agent_messaging")
    except Exception as e:
        print(f"Error in client_to_agent_messaging: {e}")


#
# FastAPI web app
#

app = FastAPI()

STATIC_DIR = Path("static")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
async def root():
    """Serves the index.html"""
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))


@app.get("/status")
async def get_status():
    """Get current connection status"""
    return {
        "active_connections": len(active_connections),
        "max_connections": MAX_CONNECTIONS,
        "connection_ids": list(active_connections)
    }


@app.post("/clear-connections")
async def clear_connections():
    """Emergency endpoint to clear all tracked connections"""
    active_connections.clear()
    return {"message": "All connections cleared", "active_connections": 0}


@app.websocket("/ws/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: int, is_audio: str):
    """Client websocket endpoint"""
    
    # Check connection limit before accepting
    if len(active_connections) >= MAX_CONNECTIONS:
        print(f"Connection limit reached. Rejecting client #{user_id}")
        await websocket.close(code=1008, reason="Connection limit reached")
        return
    
    # Wait for client connection
    await websocket.accept()
    
    # Add to active connections
    active_connections.add(user_id)
    print(f"Client #{user_id} connected, audio mode: {is_audio}. Active connections: {len(active_connections)}")

    live_events = None
    live_request_queue = None
    
    try:
        # Start agent session
        user_id_str = str(user_id)
        live_events, live_request_queue = await start_agent_session(user_id_str, is_audio == "true")

        # Start tasks
        agent_to_client_task = asyncio.create_task(
            agent_to_client_messaging(websocket, live_events)
        )
        client_to_agent_task = asyncio.create_task(
            client_to_agent_messaging(websocket, live_request_queue)
        )

        # Wait until the websocket is disconnected or an error occurs
        tasks = [agent_to_client_task, client_to_agent_task]
        _, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        
        # Cancel remaining tasks
        for task in pending:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass

    except WebSocketDisconnect:
        print(f"Client #{user_id} disconnected normally")
    except Exception as e:
        print(f"Error in websocket connection for client #{user_id}: {e}")
    
    finally:
        # Clean up
        if live_request_queue:
            live_request_queue.close()
        
        # Remove from active connections
        active_connections.discard(user_id)
        print(f"Client #{user_id} disconnected. Active connections: {len(active_connections)}")