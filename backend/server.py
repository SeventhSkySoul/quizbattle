from fastapi import FastAPI, APIRouter, HTTPException, BackgroundTasks
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import asyncio
import random
import string
import uuid
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone

from emergentintegrations.llm.chat import LlmChat, UserMessage

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

app = FastAPI()
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# ============ CONSTANTS ============
LOBBY_TIMEOUT_MINUTES = 30
QUESTION_TIMER_SECONDS = 30
TEAM_A_COLOR = "red"
TEAM_B_COLOR = "blue"

# ============ FALLBACK QUESTIONS ============
FALLBACK_QUESTIONS_BY_DIFFICULTY = {
    "easy": [
        {"question": "Сколько планет в Солнечной системе?", "options": ["7", "8", "9", "10"], "correct": 1, "image_url": None},
        {"question": "Какой самый большой океан на Земле?", "options": ["Атлантический", "Индийский", "Тихий", "Северный Ледовитый"], "correct": 2, "image_url": None},
        {"question": "Сколько цветов в радуге?", "options": ["5", "6", "7", "8"], "correct": 2, "image_url": None},
        {"question": "Какое животное является символом России?", "options": ["Волк", "Орёл", "Медведь", "Лиса"], "correct": 2, "image_url": None},
        {"question": "Сколько континентов на Земле?", "options": ["5", "6", "7", "8"], "correct": 2, "image_url": None},
        {"question": "Какая планета ближайшая к Солнцу?", "options": ["Венера", "Меркурий", "Марс", "Земля"], "correct": 1, "image_url": None},
        {"question": "Сколько букв в русском алфавите?", "options": ["30", "32", "33", "36"], "correct": 2, "image_url": None},
    ],
    "medium": [
        {"question": "В каком году была основана Москва?", "options": ["1147", "1200", "1054", "1300"], "correct": 0, "image_url": None},
        {"question": "Какой элемент имеет химический символ Au?", "options": ["Серебро", "Алюминий", "Золото", "Медь"], "correct": 2, "image_url": None},
        {"question": "Кто написал роман 'Война и мир'?", "options": ["Достоевский", "Толстой", "Тургенев", "Чехов"], "correct": 1, "image_url": None},
        {"question": "Какая страна имеет самую длинную береговую линию?", "options": ["Россия", "Австралия", "Канада", "США"], "correct": 2, "image_url": None},
        {"question": "Сколько хромосом у человека?", "options": ["42", "44", "46", "48"], "correct": 2, "image_url": None},
        {"question": "Какой газ составляет большую часть атмосферы Земли?", "options": ["Кислород", "Углекислый газ", "Водород", "Азот"], "correct": 3, "image_url": None},
        {"question": "В каком году началась Вторая мировая война?", "options": ["1937", "1938", "1939", "1941"], "correct": 2, "image_url": None},
    ],
    "hard": [
        {"question": "Какое число является основой натурального логарифма?", "options": ["π (3.14)", "e (2.71)", "φ (1.61)", "√2 (1.41)"], "correct": 1, "image_url": None},
        {"question": "Кто разработал теорию относительности?", "options": ["Ньютон", "Эйнштейн", "Бор", "Планк"], "correct": 1, "image_url": None},
        {"question": "Какой орган вырабатывает инсулин?", "options": ["Печень", "Почки", "Поджелудочная железа", "Надпочечники"], "correct": 2, "image_url": None},
        {"question": "Сколько костей у взрослого человека?", "options": ["196", "204", "206", "212"], "correct": 2, "image_url": None},
        {"question": "Что такое квантовая запутанность?", "options": ["Тип химической связи", "Явление нелокальной корреляции квантовых состояний", "Способ шифрования", "Вид гравитационного поля"], "correct": 1, "image_url": None},
        {"question": "Какой язык программирования был создан первым?", "options": ["FORTRAN", "COBOL", "LISP", "Assembly"], "correct": 3, "image_url": None},
        {"question": "Что такое теорема Ферма?", "options": ["Теорема о простых числах", "Теорема о n-ных степенях", "Теорема о пределах", "Теорема Гёделя"], "correct": 1, "image_url": None},
    ],
}

# ============ MODELS ============
class CreateGameRequest(BaseModel):
    host_name: str
    topic: str
    questions_per_team: int = 5
    difficulty: str = "medium"

class JoinGameRequest(BaseModel):
    player_name: str
    preferred_team: Optional[str] = None  # "A" or "B"

class AnswerRequest(BaseModel):
    player_id: str
    answer_index: int

class HeartbeatRequest(BaseModel):
    player_id: str

# ============ HELPER FUNCTIONS ============
def generate_pin() -> str:
    chars = string.ascii_uppercase + string.digits
    return ''.join(random.choices(chars, k=6))

async def get_unique_pin() -> str:
    for _ in range(20):
        pin = generate_pin()
        existing = await db.games.find_one({"pin": pin, "status": {"$in": ["waiting", "in_progress"]}}, {"_id": 0})
        if not existing:
            return pin
    return generate_pin()

def now_ts() -> float:
    return datetime.now(timezone.utc).timestamp()

def get_player_score_bonus(answer_time: float, question_start_time: float) -> int:
    """Speed bonus: faster answer = more points. Max +2 bonus."""
    elapsed = answer_time - question_start_time
    if elapsed <= 5:
        return 3
    elif elapsed <= 10:
        return 2
    elif elapsed <= 20:
        return 1
    return 0

# ============ AI QUESTION GENERATION ============
async def generate_questions_with_ai(topic: str, count: int, difficulty: str) -> List[dict]:
    """Generate quiz questions using Gemini AI with fallback."""
    try:
        api_key = os.environ.get('GEMINI_API_KEY') or os.environ.get('EMERGENT_LLM_KEY')
        if not api_key:
            raise ValueError("No API key")

        chat = LlmChat(
            api_key=api_key,
            session_id=f"quiz-gen-{uuid.uuid4()}",
            system_message="You are a quiz question generator. Always respond with valid JSON only."
        ).with_model("gemini", "gemini-2.0-flash")

        prompt = f"""Generate {count} quiz questions about "{topic}" with difficulty level "{difficulty}".

Return ONLY a JSON array (no markdown, no code blocks) in this exact format:
[
  {{
    "question": "Question text here?",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correct": 0,
    "image_prompt": "short description for an image related to this question"
  }}
]

Rules:
- "correct" is the 0-based index of the correct option
- Each question has exactly 4 options
- Questions should be in Russian if the topic is in Russian, otherwise in English
- Difficulty "{difficulty}": {"simple vocabulary, basic facts" if difficulty == "easy" else "moderate complexity, some analysis needed" if difficulty == "medium" else "advanced knowledge, complex reasoning"}
- Make questions engaging and educational"""

        response = await chat.send_message(UserMessage(text=prompt))
        
        # Clean response
        text = response.strip()
        if text.startswith("```"):
            text = text.split("```")[1]
            if text.startswith("json"):
                text = text[4:]
        text = text.strip()
        
        import json
        questions = json.loads(text)
        
        # Validate and normalize
        validated = []
        for q in questions:
            if not all(k in q for k in ["question", "options", "correct"]):
                continue
            if len(q["options"]) != 4:
                continue
            validated.append({
                "question": q["question"],
                "options": q["options"],
                "correct": int(q["correct"]),
                "image_url": None,
                "image_prompt": q.get("image_prompt", "")
            })
        
        if len(validated) >= count:
            return validated[:count]
        
        logger.warning(f"AI returned only {len(validated)} valid questions, needed {count}")
        return validated

    except Exception as e:
        logger.error(f"AI question generation failed: {e}")
        return []

async def generate_image_for_question(question: dict) -> str:
    """Generate image URL for a question using Gemini."""
    return None  # Images optional, skip for now to save API quota

# ============ API ROUTES ============

@api_router.post("/games")
async def create_game(request: CreateGameRequest, background_tasks: BackgroundTasks):
    """Create a new game. Returns pin and host player_id."""
    pin = await get_unique_pin()
    host_id = str(uuid.uuid4())
    
    game_doc = {
        "pin": pin,
        "status": "waiting",
        "host_id": host_id,
        "host_name": request.host_name,
        "topic": request.topic,
        "questions_per_team": request.questions_per_team,
        "difficulty": request.difficulty,
        "created_at": now_ts(),
        "started_at": None,
        "ended_at": None,
        "players": {
            host_id: {
                "id": host_id,
                "name": request.host_name,
                "team": "A",
                "is_host": True,
                "score": 0,
                "correct_answers": 0,
                "total_answers": 0,
                "joined_at": now_ts(),
                "last_heartbeat": now_ts()
            }
        },
        "teams": {
            "A": {"name": "Команда А", "color": "red", "score": 0},
            "B": {"name": "Команда Б", "color": "blue", "score": 0}
        },
        "questions": [],
        "current_question_index": -1,
        "current_team": "A",
        "question_started_at": None,
        "answered_players": [],
        "team_answered": False,
        "round_number": 0,
        "questions_asked_A": 0,
        "questions_asked_B": 0,
    }
    
    await db.games.insert_one(game_doc)
    
    # Generate questions in background
    background_tasks.add_task(generate_and_store_questions, pin, request.topic, request.questions_per_team, request.difficulty)
    
    logger.info(f"Game created: PIN={pin}, host={request.host_name}")
    
    return {
        "pin": pin,
        "player_id": host_id,
        "host_name": request.host_name,
        "is_host": True
    }

async def generate_and_store_questions(pin: str, topic: str, count: int, difficulty: str):
    """Background task to generate questions."""
    try:
        # Generate questions for both teams (2x count total)
        total_needed = count * 2
        
        logger.info(f"Generating {total_needed} questions for game {pin} on topic '{topic}'")
        questions = await generate_questions_with_ai(topic, total_needed, difficulty)
        
        if len(questions) < total_needed:
            # Fill with fallback questions
            fallback = FALLBACK_QUESTIONS_BY_DIFFICULTY.get(difficulty, FALLBACK_QUESTIONS_BY_DIFFICULTY["medium"])
            # Shuffle fallback
            shuffled_fallback = fallback.copy()
            random.shuffle(shuffled_fallback)
            # Fill missing
            needed = total_needed - len(questions)
            for i in range(needed):
                questions.append(shuffled_fallback[i % len(shuffled_fallback)])
        
        # Assign teams to questions alternately: A, B, A, B...
        for i, q in enumerate(questions):
            q["team"] = "A" if i % 2 == 0 else "B"
            q["answered"] = False
            q["winner_team"] = None
        
        await db.games.update_one(
            {"pin": pin},
            {"$set": {"questions": questions, "questions_ready": True}}
        )
        logger.info(f"Questions generated and stored for game {pin}: {len(questions)} questions")
        
    except Exception as e:
        logger.error(f"Failed to generate questions for game {pin}: {e}")
        # Store fallback questions
        fallback = FALLBACK_QUESTIONS_BY_DIFFICULTY.get(difficulty, FALLBACK_QUESTIONS_BY_DIFFICULTY["medium"])
        shuffled = fallback.copy() * 3
        random.shuffle(shuffled)
        questions = []
        for i in range(count * 2):
            q = shuffled[i % len(shuffled)].copy()
            q["team"] = "A" if i % 2 == 0 else "B"
            q["answered"] = False
            q["winner_team"] = None
            questions.append(q)
        
        await db.games.update_one(
            {"pin": pin},
            {"$set": {"questions": questions, "questions_ready": True}}
        )

@api_router.get("/games/{pin}")
async def get_game_state(pin: str, player_id: Optional[str] = None):
    """Get full game state for polling."""
    game = await db.games.find_one({"pin": pin.upper()}, {"_id": 0})
    if not game:
        raise HTTPException(status_code=404, detail="Game not found")
    
    # Check lobby timeout (30 minutes)
    if game.get("status") == "waiting":
        created_at = game.get("created_at", now_ts())
        if now_ts() - created_at > LOBBY_TIMEOUT_MINUTES * 60:
            await db.games.update_one({"pin": pin.upper()}, {"$set": {"status": "expired"}})
            game["status"] = "expired"
    
    # Build safe response (hide correct answers unless game ended)
    is_host = player_id == game.get("host_id")
    game_status = game.get("status")
    
    questions_safe = []
    for i, q in enumerate(game.get("questions", [])):
        q_safe = {
            "question": q.get("question", ""),
            "options": q.get("options", []),
            "team": q.get("team", "A"),
            "answered": q.get("answered", False),
            "winner_team": q.get("winner_team"),
            "image_url": q.get("image_url"),
        }
        # Show correct answer only after question is answered or game ended
        if q.get("answered") or game_status == "completed":
            q_safe["correct"] = q.get("correct", 0)
        questions_safe.append(q_safe)
    
    current_q = None
    current_idx = game.get("current_question_index", -1)
    if 0 <= current_idx < len(game.get("questions", [])):
        q = game["questions"][current_idx]
        current_q = {
            "index": current_idx,
            "question": q.get("question", ""),
            "options": q.get("options", []),
            "team": q.get("team", "A"),
            "image_url": q.get("image_url"),
            "answered": q.get("answered", False),
        }
        if q.get("answered") or game_status == "completed":
            current_q["correct"] = q.get("correct", 0)
            current_q["winner_team"] = q.get("winner_team")

    players_list = list(game.get("players", {}).values())
    
    return {
        "pin": game["pin"],
        "status": game["status"],
        "host_id": game["host_id"],
        "host_name": game["host_name"],
        "topic": game["topic"],
        "difficulty": game.get("difficulty", "medium"),
        "questions_per_team": game["questions_per_team"],
        "questions_ready": game.get("questions_ready", False),
        "players": players_list,
        "teams": game["teams"],
        "current_question": current_q,
        "current_question_index": current_idx,
        "current_team": game.get("current_team", "A"),
        "question_started_at": game.get("question_started_at"),
        "question_timer": QUESTION_TIMER_SECONDS,
        "answered_players": game.get("answered_players", []),
        "team_answered": game.get("team_answered", False),
        "questions_count": len(game.get("questions", [])),
        "questions_asked_A": game.get("questions_asked_A", 0),
        "questions_asked_B": game.get("questions_asked_B", 0),
        "total_questions": game.get("questions_per_team", 5) * 2,
        "winner": game.get("winner"),
        "created_at": game.get("created_at"),
        "questions": questions_safe,
    }

@api_router.post("/games/{pin}/join")
async def join_game(pin: str, request: JoinGameRequest):
    """Join a game by PIN."""
    game = await db.games.find_one({"pin": pin.upper()}, {"_id": 0})
    if not game:
        raise HTTPException(status_code=404, detail="Игра не найдена")
    
    if game["status"] not in ["waiting", "in_progress"]:
        raise HTTPException(status_code=400, detail="Игра уже завершена или недоступна")
    
    # Check if player name already exists → return existing
    for pid, player in game.get("players", {}).items():
        if player["name"].lower() == request.player_name.lower():
            return {
                "player_id": pid,
                "name": player["name"],
                "team": player["team"],
                "is_host": player.get("is_host", False),
                "pin": pin.upper(),
                "game_status": game["status"]
            }
    
    player_id = str(uuid.uuid4())
    
    # Determine team assignment
    players = game.get("players", {})
    team_a_count = sum(1 for p in players.values() if p.get("team") == "A")
    team_b_count = sum(1 for p in players.values() if p.get("team") == "B")
    
    if request.preferred_team in ["A", "B"]:
        team = request.preferred_team
    else:
        # Auto-balance
        team = "A" if team_a_count <= team_b_count else "B"
    
    player_doc = {
        "id": player_id,
        "name": request.player_name,
        "team": team,
        "is_host": False,
        "score": 0,
        "correct_answers": 0,
        "total_answers": 0,
        "joined_at": now_ts(),
        "last_heartbeat": now_ts()
    }
    
    await db.games.update_one(
        {"pin": pin.upper()},
        {"$set": {f"players.{player_id}": player_doc}}
    )
    
    logger.info(f"Player joined: {request.player_name} -> team {team} in game {pin}")
    
    return {
        "player_id": player_id,
        "name": request.player_name,
        "team": team,
        "is_host": False,
        "pin": pin.upper(),
        "game_status": game["status"]
    }

@api_router.post("/games/{pin}/team")
async def change_team(pin: str, player_id: str, new_team: str):
    """Change player's team (only allowed in lobby)."""
    if new_team not in ["A", "B"]:
        raise HTTPException(status_code=400, detail="Team must be A or B")
    
    game = await db.games.find_one({"pin": pin.upper()}, {"_id": 0})
    if not game:
        raise HTTPException(status_code=404, detail="Game not found")
    
    if game["status"] != "waiting":
        raise HTTPException(status_code=400, detail="Cannot change team after game started")
    
    if player_id not in game.get("players", {}):
        raise HTTPException(status_code=404, detail="Player not found")
    
    await db.games.update_one(
        {"pin": pin.upper()},
        {"$set": {f"players.{player_id}.team": new_team}}
    )
    
    return {"success": True, "team": new_team}

@api_router.post("/games/{pin}/start")
async def start_game(pin: str, player_id: str):
    """Start the game (host only)."""
    game = await db.games.find_one({"pin": pin.upper()}, {"_id": 0})
    if not game:
        raise HTTPException(status_code=404, detail="Game not found")
    
    if game["host_id"] != player_id:
        raise HTTPException(status_code=403, detail="Only host can start the game")
    
    if game["status"] != "waiting":
        raise HTTPException(status_code=400, detail="Game already started")
    
    players = game.get("players", {})
    if len(players) < 1:
        raise HTTPException(status_code=400, detail="Need at least 1 player")
    
    if not game.get("questions_ready", False):
        raise HTTPException(status_code=400, detail="Questions are still being generated, please wait")
    
    questions = game.get("questions", [])
    if not questions:
        raise HTTPException(status_code=400, detail="No questions available")
    
    # Find first question
    first_q_idx = 0
    first_team = questions[0].get("team", "A") if questions else "A"
    
    await db.games.update_one(
        {"pin": pin.upper()},
        {"$set": {
            "status": "in_progress",
            "started_at": now_ts(),
            "current_question_index": 0,
            "current_team": first_team,
            "question_started_at": now_ts(),
            "answered_players": [],
            "team_answered": False,
        }}
    )
    
    logger.info(f"Game started: {pin}")
    return {"success": True, "message": "Game started!"}

@api_router.post("/games/{pin}/answer")
async def submit_answer(pin: str, request: AnswerRequest):
    """Submit an answer for current question."""
    game = await db.games.find_one({"pin": pin.upper()}, {"_id": 0})
    if not game:
        raise HTTPException(status_code=404, detail="Game not found")
    
    if game["status"] != "in_progress":
        raise HTTPException(status_code=400, detail="Game not in progress")
    
    players = game.get("players", {})
    if request.player_id not in players:
        raise HTTPException(status_code=404, detail="Player not found")
    
    player = players[request.player_id]
    current_idx = game.get("current_question_index", -1)
    
    if current_idx < 0 or current_idx >= len(game.get("questions", [])):
        raise HTTPException(status_code=400, detail="No active question")
    
    current_q = game["questions"][current_idx]
    current_team = game.get("current_team", "A")
    
    # Check if it's this player's team's turn
    if player["team"] != current_team:
        raise HTTPException(status_code=400, detail="Not your team's turn")
    
    # Check if player already answered
    answered_players = game.get("answered_players", [])
    if request.player_id in answered_players:
        raise HTTPException(status_code=400, detail="Already answered")
    
    # Check timer
    question_started_at = game.get("question_started_at", now_ts())
    elapsed = now_ts() - question_started_at
    if elapsed > QUESTION_TIMER_SECONDS + 2:  # 2 sec grace period
        raise HTTPException(status_code=400, detail="Time is up!")
    
    is_correct = request.answer_index == current_q.get("correct", -1)
    answer_time = now_ts()
    
    # Calculate score with speed bonus
    points = 0
    if is_correct:
        base_points = 1
        bonus = get_player_score_bonus(answer_time, question_started_at)
        points = base_points + bonus
    
    # Update player stats
    new_player_score = player.get("score", 0) + points
    new_correct = player.get("correct_answers", 0) + (1 if is_correct else 0)
    new_total = player.get("total_answers", 0) + 1
    
    # Add player to answered list
    new_answered = answered_players + [request.player_id]
    
    # Count team members for current team
    team_members = [pid for pid, p in players.items() if p.get("team") == current_team]
    all_team_answered = all(pid in new_answered for pid in team_members)
    
    update_ops = {
        f"players.{request.player_id}.score": new_player_score,
        f"players.{request.player_id}.correct_answers": new_correct,
        f"players.{request.player_id}.total_answers": new_total,
        "answered_players": new_answered,
    }
    
    # If team fully answered OR first answer determines team result
    if all_team_answered or len(new_answered) == 1:
        # First correct answer wins for the team
        if is_correct:
            new_team_score = game["teams"][current_team]["score"] + points
            update_ops[f"teams.{current_team}.score"] = new_team_score
            update_ops[f"questions.{current_idx}.answered"] = True
            update_ops[f"questions.{current_idx}.winner_team"] = current_team
            update_ops["team_answered"] = True
    
    await db.games.update_one({"pin": pin.upper()}, {"$set": update_ops})
    
    return {
        "success": True,
        "is_correct": is_correct,
        "points": points,
        "correct_answer": current_q.get("correct", 0),
    }

@api_router.post("/games/{pin}/next")
async def next_question(pin: str, player_id: str):
    """Move to next question (host only, or auto after timeout)."""
    game = await db.games.find_one({"pin": pin.upper()}, {"_id": 0})
    if not game:
        raise HTTPException(status_code=404, detail="Game not found")
    
    if game["status"] != "in_progress":
        raise HTTPException(status_code=400, detail="Game not in progress")
    
    if game["host_id"] != player_id:
        raise HTTPException(status_code=403, detail="Only host can advance questions")
    
    await _advance_question(pin.upper(), game)
    return {"success": True}

async def _advance_question(pin: str, game: dict):
    """Internal function to move to next question."""
    questions = game.get("questions", [])
    current_idx = game.get("current_question_index", 0)
    
    # Find next unanswered question
    next_idx = current_idx + 1
    
    if next_idx >= len(questions):
        # Game over
        teams = game.get("teams", {})
        score_a = teams.get("A", {}).get("score", 0)
        score_b = teams.get("B", {}).get("score", 0)
        
        if score_a > score_b:
            winner = "A"
        elif score_b > score_a:
            winner = "B"
        else:
            winner = "draw"
        
        await db.games.update_one(
            {"pin": pin},
            {"$set": {
                "status": "completed",
                "ended_at": now_ts(),
                "winner": winner,
            }}
        )
        logger.info(f"Game {pin} completed. Winner: {winner}")
        return
    
    next_q = questions[next_idx]
    next_team = next_q.get("team", "A")
    
    await db.games.update_one(
        {"pin": pin},
        {"$set": {
            "current_question_index": next_idx,
            "current_team": next_team,
            "question_started_at": now_ts(),
            "answered_players": [],
            "team_answered": False,
        }}
    )

@api_router.post("/games/{pin}/heartbeat")
async def player_heartbeat(pin: str, request: HeartbeatRequest):
    """Update player's last seen timestamp."""
    await db.games.update_one(
        {"pin": pin.upper()},
        {"$set": {f"players.{request.player_id}.last_heartbeat": now_ts()}}
    )
    return {"success": True}

@api_router.post("/games/{pin}/auto_advance")
async def auto_advance(pin: str):
    """Auto advance to next question if timer expired (called by frontend polling)."""
    game = await db.games.find_one({"pin": pin.upper()}, {"_id": 0})
    if not game or game["status"] != "in_progress":
        return {"advanced": False}
    
    question_started_at = game.get("question_started_at")
    if not question_started_at:
        return {"advanced": False}
    
    elapsed = now_ts() - question_started_at
    team_answered = game.get("team_answered", False)
    
    # Advance if timer expired OR team already answered (with 3s display delay)
    should_advance = False
    if elapsed > QUESTION_TIMER_SECONDS + 1 and not team_answered:
        # Timer expired, mark question as skipped
        current_idx = game.get("current_question_index", 0)
        await db.games.update_one(
            {"pin": pin.upper()},
            {"$set": {
                f"questions.{current_idx}.answered": True,
                f"questions.{current_idx}.winner_team": None,
                "team_answered": True,
            }}
        )
        should_advance = True
    elif team_answered and elapsed > QUESTION_TIMER_SECONDS * 0.3:
        should_advance = True
    
    if should_advance:
        game_fresh = await db.games.find_one({"pin": pin.upper()}, {"_id": 0})
        if game_fresh:
            await _advance_question(pin.upper(), game_fresh)
        return {"advanced": True}
    
    return {"advanced": False}

@api_router.get("/games/{pin}/stats")
async def get_stats(pin: str):
    """Get post-game statistics."""
    game = await db.games.find_one({"pin": pin.upper()}, {"_id": 0})
    if not game:
        raise HTTPException(status_code=404, detail="Game not found")
    
    players = list(game.get("players", {}).values())
    players_sorted = sorted(players, key=lambda x: x.get("score", 0), reverse=True)
    
    return {
        "pin": game["pin"],
        "topic": game["topic"],
        "teams": game.get("teams", {}),
        "winner": game.get("winner"),
        "players": players_sorted,
        "total_questions": len(game.get("questions", [])),
        "duration_seconds": (game.get("ended_at", now_ts()) - game.get("started_at", now_ts())) if game.get("started_at") else 0,
    }

@api_router.get("/")
async def root():
    return {"message": "QuizBattle API v1.0"}

app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
