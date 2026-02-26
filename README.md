# QUIZBATTLE
### Командная квиз-битва в реальном времени
> Powered by QuizBattle (Сбер Кейс)

![QuizBattle](https://img.shields.io/badge/QuizBattle-v1.0-d946ef?style=for-the-badge)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi)
![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react)
![AI](https://img.shields.io/badge/Gemini_AI-4285F4?style=for-the-badge&logo=google)

## Описание

**QuizBattle** — веб-сервис для командных квиз-соревнований в реальном времени. Хост создаёт игру, отправляет PIN-код друзьям/коллегам, и начинается битва команд!

### Особенности:
- Создание игры за 30 секунд — просто введите тему
- AI-генерация вопросов через Google Gemini
- Реальное время через API polling (без WebSocket)
- Выбор команды при входе
- Бонус за скорость ответа
- Таймер 30 секунд на вопрос
- Статистика каждого игрока

## Стек технологий

| Компонент | Технология |
|-----------|-----------|
| Backend | Python 3.11 + FastAPI |
| Frontend | React 19 + Tailwind CSS + Framer Motion |
| Database | MongoDB |
| AI | Google Gemini 2.0 Flash |
| Real-time | API Polling (1.5 сек) |
| Fonts | Orbitron, Chakra Petch, Space Grotesk |

## Установка и запуск

### Требования
- Python 3.9+
- Node.js 18+
- MongoDB
- Google Gemini API Key

### Backend
```bash
cd backend
pip install -r requirements.txt
# Создать .env файл:
echo "MONGO_URL=mongodb://localhost:27017" > .env
echo "DB_NAME=quizbattle" >> .env
echo "GEMINI_API_KEY=your_key_here" >> .env
uvicorn server:app --host 0.0.0.0 --port 8001 --reload
```

### Frontend
```bash
cd frontend
yarn install
echo "REACT_APP_BACKEND_URL=http://localhost:8001" > .env
yarn start
```

## Геймплей

1. **Хост** создаёт игру → вводит тему → получает PIN
2. **Игроки** заходят на сайт → вводят PIN и имя → выбирают команду А или Б
3. **Хост** нажимает "Начать игру" (когда все готовы)
4. **Вопросы** задаются командам поочерёдно (А, Б, А, Б...)
5. **30 секунд** на ответ, быстрее → больше очков
6. **Итоги** — финальный счёт и статистика каждого игрока

## Система очков

| Время ответа | Очки |
|-------------|------|
| ≤ 5 сек | 3 очка |
| 6-10 сек | 2 очка |
| 11-20 сек | 1 очко |
| > 20 сек | 0 очков |

## API Endpoints

| Метод | Endpoint | Описание |
|-------|----------|---------|
| POST | /api/games | Создать игру |
| GET | /api/games/{pin} | Состояние игры |
| POST | /api/games/{pin}/join | Присоединиться |
| POST | /api/games/{pin}/team | Сменить команду |
| POST | /api/games/{pin}/start | Начать игру |
| POST | /api/games/{pin}/answer | Ответить на вопрос |
| POST | /api/games/{pin}/next | Следующий вопрос |
| POST | /api/games/{pin}/auto_advance | Авто-переход |
| GET | /api/games/{pin}/stats | Статистика |

## Команда

- **ilitvenom** — Full-stack разработка

## Лицензия

MIT
