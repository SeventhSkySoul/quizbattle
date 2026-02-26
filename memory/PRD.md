# QuizBattle PRD

## Original Problem Statement
Командная квиз-игра в реальном времени (Сбер Кейс). Два игрока/команды отвечают на вопросы.
Хост создаёт игру, игроки входят по PIN. AI (Gemini) генерирует вопросы.

## Architecture

### Backend: FastAPI + MongoDB
- `POST /api/games` — создать игру
- `GET /api/games/{pin}` — polling состояния
- `POST /api/games/{pin}/join` — присоединиться
- `POST /api/games/{pin}/team` — сменить команду
- `POST /api/games/{pin}/start` — старт (хост)
- `POST /api/games/{pin}/answer` — ответить
- `POST /api/games/{pin}/next` — следующий вопрос (хост)
- `POST /api/games/{pin}/auto_advance` — авто-переход по таймеру
- `GET /api/games/{pin}/stats` — статистика

### Frontend: React 19 + Tailwind + Framer Motion
- HomePage — PIN вход + создание
- CreateGamePage — форма создания
- LobbyPage — ожидание, выбор команды, PIN
- GamePage — вопрос + таймер + ответы + счёт
- ResultsPage — итоги + статистика

## User Personas
- Школьники/студенты 14-22 лет
- Организаторы хакатонов
- Учителя для уроков
- Команды для тимбилдинга

## What's Implemented (2026-02-26)
- [x] Cyberpunk дизайн (Orbitron, Chakra Petch, Space Grotesk)
- [x] Создание игры с темой, сложностью (easy/medium/hard), кол-вом вопросов (5/6/7)
- [x] Gemini 2.0 Flash AI генерация вопросов + fallback
- [x] 6-символьный PIN код
- [x] Лобби: PIN, список игроков по командам, выбор команды А/Б
- [x] Хост видит себя в лобби (bug fix)
- [x] Кнопка старта только для хоста
- [x] API polling (не WebSocket) — нет проблем с перезагрузкой
- [x] Возврат к игре после перезагрузки (localStorage)
- [x] Таймер 30 сек на вопрос
- [x] Бонус за скорость (3/2/1 очко)
- [x] Авто-переход к след. вопросу после таймера
- [x] Лимит лобби 30 мин
- [x] Страница результатов + статистика
- [x] GitHub: https://github.com/SeventhSkySoul/quizbattle

## GitHub
- Repo: https://github.com/SeventhSkySoul/quizbattle
- User: SeventhSkySoul

## Backlog (P1)
- [ ] Генерация изображений для вопросов (Gemini Nano Banana)
- [ ] Звуковые эффекты (таймер, правильный/неправильный ответ)
- [ ] Хост может пропустить вопрос
- [ ] Режим "все против всех"
- [ ] Сохранение результатов в файл

## Backlog (P2)
- [ ] История игр в MongoDB
- [ ] Профили игроков
- [ ] Рейтинг игроков
- [ ] Пароль на комнату
