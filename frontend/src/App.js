import React, { useState, useEffect, useCallback, useRef } from 'react';
import { BrowserRouter, Routes, Route, useNavigate, useParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import { Toaster, toast } from 'sonner';
import './App.css';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;
const POLL_INTERVAL = 1500; // ms

// ============ API HELPERS ============
const api = {
  createGame: (data) => axios.post(`${API}/games`, data).then(r => r.data),
  getGame: (pin, playerId) => axios.get(`${API}/games/${pin}`, { params: { player_id: playerId } }).then(r => r.data),
  joinGame: (pin, data) => axios.post(`${API}/games/${pin}/join`, data).then(r => r.data),
  changeTeam: (pin, playerId, team) => axios.post(`${API}/games/${pin}/team`, null, { params: { player_id: playerId, new_team: team } }).then(r => r.data),
  startGame: (pin, playerId) => axios.post(`${API}/games/${pin}/start`, null, { params: { player_id: playerId } }).then(r => r.data),
  submitAnswer: (pin, data) => axios.post(`${API}/games/${pin}/answer`, data).then(r => r.data),
  nextQuestion: (pin, playerId) => axios.post(`${API}/games/${pin}/next`, null, { params: { player_id: playerId } }).then(r => r.data),
  heartbeat: (pin, playerId) => axios.post(`${API}/games/${pin}/heartbeat`, { player_id: playerId }).then(r => r.data),
  autoAdvance: (pin) => axios.post(`${API}/games/${pin}/auto_advance`).then(r => r.data),
  getStats: (pin) => axios.get(`${API}/games/${pin}/stats`).then(r => r.data),
};

// ============ STORAGE HELPERS ============
const storage = {
  save: (key, val) => { try { localStorage.setItem(key, JSON.stringify(val)); } catch {} },
  load: (key) => { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch { return null; } },
  clear: (key) => { try { localStorage.removeItem(key); } catch {} },
};

// ============ COMPONENTS ============

const ScanLine = () => <div className="scan-line" />;

const GlitchText = ({ children, className = '' }) => (
  <span className={`font-game ${className}`} style={{ position: 'relative' }}>
    {children}
  </span>
);

const Logo3D = ({ size = 'large' }) => {
  const sizes = {
    large: 'text-5xl md:text-7xl',
    medium: 'text-3xl md:text-4xl',
    small: 'text-xl md:text-2xl',
  };
  return (
    <div className={`logo-3d text-glow-primary ${sizes[size]} font-game uppercase`} data-testid="logo">
      <span style={{ color: '#d946ef' }}>QUIZ</span>
      <span style={{ color: '#00f3ff' }}>BATTLE</span>
      <div className="text-xs font-hud tracking-widest mt-1" style={{ color: 'rgba(255,255,255,0.3)', fontSize: '0.5rem' }}>
        powered by QuizBattle
      </div>
    </div>
  );
};

const TeamBadge = ({ team, className = '' }) => {
  const config = {
    A: { label: 'Команда А', color: '#ef4444', bg: 'rgba(239,68,68,0.15)', border: 'rgba(239,68,68,0.4)' },
    B: { label: 'Команда Б', color: '#3b82f6', bg: 'rgba(59,130,246,0.15)', border: 'rgba(59,130,246,0.4)' },
  };
  const c = config[team] || config.A;
  return (
    <span
      className={`badge ${className}`}
      style={{ background: c.bg, color: c.color, border: `1px solid ${c.border}` }}
      data-testid={`team-badge-${team}`}
    >
      {c.label}
    </span>
  );
};

const TimerBar = ({ timeLeft, total }) => {
  const pct = (timeLeft / total) * 100;
  const cls = timeLeft <= 5 ? 'danger' : timeLeft <= 10 ? 'warning' : '';
  const timerColor = timeLeft <= 5 ? '#ef4444' : timeLeft <= 10 ? '#eab308' : '#d946ef';
  return (
    <div className="w-full" data-testid="timer-bar">
      <div className="flex justify-between items-center mb-2">
        <span className="text-xs font-hud uppercase tracking-wider" style={{ color: 'rgba(255,255,255,0.4)' }}>Таймер</span>
        <span
          className="font-game font-bold text-2xl"
          style={{ color: timerColor, textShadow: `0 0 10px ${timerColor}` }}
          data-testid="timer-display"
        >
          {timeLeft}s
        </span>
      </div>
      <div className="w-full h-2 bg-white/5 rounded-none overflow-hidden">
        <div className={`timer-bar ${cls}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
};

// ============ HOME PAGE ============
const HomePage = () => {
  const navigate = useNavigate();
  const [mode, setMode] = useState('home'); // home | join | create
  const [pin, setPin] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [loading, setLoading] = useState(false);

  // Check for saved session
  useEffect(() => {
    const session = storage.load('quizbattle_session');
    if (session && session.pin) {
      setPin(session.pin);
    }
  }, []);

  const handleJoin = async () => {
    if (!pin.trim() || !playerName.trim()) {
      toast.error('Введите PIN и имя!');
      return;
    }
    setLoading(true);
    try {
      const result = await api.joinGame(pin.trim().toUpperCase(), { player_name: playerName.trim() });
      storage.save('quizbattle_session', {
        pin: result.pin,
        player_id: result.player_id,
        player_name: result.name,
        is_host: result.is_host,
      });
      if (result.game_status === 'in_progress') {
        navigate(`/game/${result.pin}`);
      } else {
        navigate(`/lobby/${result.pin}`);
      }
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Ошибка подключения к игре');
    } finally {
      setLoading(false);
    }
  };

  const handleReturnToGame = () => {
    const session = storage.load('quizbattle_session');
    if (session?.pin) {
      navigate(`/game/${session.pin}`);
    }
  };

  const savedSession = storage.load('quizbattle_session');

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6" data-testid="home-page">
      <ScanLine />
      
      <motion.div
        initial={{ opacity: 0, y: -30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="text-center mb-12"
      >
        <Logo3D size="large" />
        <p className="mt-4 text-sm font-hud tracking-widest uppercase" style={{ color: 'rgba(255,255,255,0.4)' }}>
          Командная квиз-битва в реальном времени
        </p>
      </motion.div>

      <AnimatePresence mode="wait">
        {mode === 'home' && (
          <motion.div
            key="home-buttons"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="flex flex-col gap-4 w-full max-w-sm"
          >
            <button
              data-testid="btn-join-game"
              onClick={() => setMode('join')}
              className="btn-neon w-full py-4 text-lg"
            >
              Войти по PIN
            </button>
            <button
              data-testid="btn-create-game"
              onClick={() => navigate('/create')}
              className="w-full py-4 text-lg font-hud font-bold uppercase tracking-widest"
              style={{
                background: 'rgba(217,70,239,0.1)',
                border: '2px solid rgba(217,70,239,0.4)',
                color: '#d946ef',
                transition: 'all 0.2s',
              }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(217,70,239,0.2)'}
              onMouseLeave={e => e.currentTarget.style.background = 'rgba(217,70,239,0.1)'}
            >
              Создать игру
            </button>
            {savedSession?.pin && (
              <button
                data-testid="btn-return-game"
                onClick={handleReturnToGame}
                className="w-full py-3 text-sm font-hud uppercase tracking-wider"
                style={{
                  background: 'rgba(0,243,255,0.05)',
                  border: '1px solid rgba(0,243,255,0.3)',
                  color: '#00f3ff',
                  transition: 'all 0.2s',
                }}
              >
                Вернуться в игру ({savedSession.pin})
              </button>
            )}
          </motion.div>
        )}

        {mode === 'join' && (
          <motion.div
            key="join-form"
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -30 }}
            className="hud-card p-8 w-full max-w-md"
          >
            <h2 className="font-hud text-xl uppercase tracking-wider mb-6" style={{ color: 'rgba(255,255,255,0.8)' }}>
              Войти в игру
            </h2>
            <div className="space-y-4">
              <div>
                <label className="text-xs font-hud uppercase tracking-widest mb-2 block" style={{ color: 'rgba(255,255,255,0.4)' }}>
                  PIN код игры
                </label>
                <input
                  data-testid="input-pin"
                  type="text"
                  value={pin}
                  onChange={e => setPin(e.target.value.toUpperCase())}
                  placeholder="AB12CD"
                  maxLength={6}
                  className="game-input w-full p-4 text-4xl text-center"
                  style={{ letterSpacing: '0.3em' }}
                  onKeyPress={e => e.key === 'Enter' && handleJoin()}
                />
              </div>
              <div>
                <label className="text-xs font-hud uppercase tracking-widest mb-2 block" style={{ color: 'rgba(255,255,255,0.4)' }}>
                  Ваше имя
                </label>
                <input
                  data-testid="input-player-name"
                  type="text"
                  value={playerName}
                  onChange={e => setPlayerName(e.target.value)}
                  placeholder="Игрок"
                  maxLength={20}
                  className="game-input w-full p-4 text-xl text-center"
                  onKeyPress={e => e.key === 'Enter' && handleJoin()}
                />
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  data-testid="btn-back"
                  onClick={() => setMode('home')}
                  className="flex-1 py-3 font-hud uppercase tracking-wider text-sm"
                  style={{ background: 'transparent', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.4)' }}
                >
                  Назад
                </button>
                <button
                  data-testid="btn-join-submit"
                  onClick={handleJoin}
                  disabled={loading}
                  className="flex-2 py-3 px-8 font-hud font-bold uppercase tracking-wider"
                  style={{
                    background: loading ? 'rgba(217,70,239,0.2)' : 'rgba(217,70,239,0.8)',
                    border: '2px solid #d946ef',
                    color: loading ? '#d946ef' : '#000',
                    cursor: loading ? 'not-allowed' : 'pointer',
                    minWidth: '140px',
                  }}
                >
                  {loading ? 'Подключение...' : 'Войти'}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// ============ CREATE GAME PAGE ============
const CreateGamePage = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    host_name: '',
    topic: '',
    questions_per_team: 5,
    difficulty: 'medium',
  });
  const [loading, setLoading] = useState(false);

  const handleCreate = async () => {
    if (!form.host_name.trim() || !form.topic.trim()) {
      toast.error('Заполните все поля!');
      return;
    }
    setLoading(true);
    try {
      const result = await api.createGame(form);
      storage.save('quizbattle_session', {
        pin: result.pin,
        player_id: result.player_id,
        player_name: result.host_name,
        is_host: true,
      });
      toast.success(`Игра создана! PIN: ${result.pin}`);
      navigate(`/lobby/${result.pin}`);
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Ошибка создания игры');
    } finally {
      setLoading(false);
    }
  };

  const difficulties = [
    { value: 'easy', label: 'Лёгкий', color: '#22c55e' },
    { value: 'medium', label: 'Средний', color: '#eab308' },
    { value: 'hard', label: 'Сложный', color: '#ef4444' },
  ];

  const questionCounts = [5, 6, 7];

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6" data-testid="create-game-page">
      <ScanLine />
      
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-lg"
      >
        <div className="mb-8 flex items-center gap-4">
          <button
            data-testid="btn-back-home"
            onClick={() => navigate('/')}
            className="text-xs font-hud uppercase tracking-wider"
            style={{ color: 'rgba(255,255,255,0.3)', background: 'none', border: 'none', cursor: 'pointer' }}
          >
            ← Назад
          </button>
          <h1 className="font-game text-2xl uppercase" style={{ color: '#d946ef' }}>
            Создать игру
          </h1>
        </div>

        <div className="hud-card p-8 space-y-6">
          <div>
            <label className="text-xs font-hud uppercase tracking-widest mb-2 block" style={{ color: 'rgba(255,255,255,0.4)' }}>
              Ваше имя (Хост)
            </label>
            <input
              data-testid="input-host-name"
              type="text"
              value={form.host_name}
              onChange={e => setForm(f => ({ ...f, host_name: e.target.value }))}
              placeholder="Хост"
              maxLength={20}
              className="game-input w-full p-4 text-xl text-center"
            />
          </div>

          <div>
            <label className="text-xs font-hud uppercase tracking-widest mb-2 block" style={{ color: 'rgba(255,255,255,0.4)' }}>
              Тема вопросов
            </label>
            <input
              data-testid="input-topic"
              type="text"
              value={form.topic}
              onChange={e => setForm(f => ({ ...f, topic: e.target.value }))}
              placeholder="ИСТОРИЯ РОССИИ"
              maxLength={50}
              className="game-input w-full p-4 text-lg text-center"
            />
          </div>

          <div>
            <label className="text-xs font-hud uppercase tracking-widest mb-3 block" style={{ color: 'rgba(255,255,255,0.4)' }}>
              Сложность
            </label>
            <div className="flex gap-3">
              {difficulties.map(d => (
                <button
                  key={d.value}
                  data-testid={`btn-difficulty-${d.value}`}
                  onClick={() => setForm(f => ({ ...f, difficulty: d.value }))}
                  className="flex-1 py-3 font-hud font-bold uppercase text-sm tracking-wider transition-all"
                  style={{
                    border: `2px solid ${form.difficulty === d.value ? d.color : 'rgba(255,255,255,0.1)'}`,
                    background: form.difficulty === d.value ? `${d.color}20` : 'transparent',
                    color: form.difficulty === d.value ? d.color : 'rgba(255,255,255,0.4)',
                    cursor: 'pointer',
                  }}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-hud uppercase tracking-widest mb-3 block" style={{ color: 'rgba(255,255,255,0.4)' }}>
              Вопросов для каждой команды
            </label>
            <div className="flex gap-3">
              {questionCounts.map(n => (
                <button
                  key={n}
                  data-testid={`btn-questions-${n}`}
                  onClick={() => setForm(f => ({ ...f, questions_per_team: n }))}
                  className="flex-1 py-4 font-game text-2xl transition-all"
                  style={{
                    border: `2px solid ${form.questions_per_team === n ? '#d946ef' : 'rgba(255,255,255,0.1)'}`,
                    background: form.questions_per_team === n ? 'rgba(217,70,239,0.15)' : 'transparent',
                    color: form.questions_per_team === n ? '#d946ef' : 'rgba(255,255,255,0.3)',
                    cursor: 'pointer',
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <button
            data-testid="btn-create-submit"
            onClick={handleCreate}
            disabled={loading}
            className="w-full py-5 font-hud font-bold text-lg uppercase tracking-widest mt-4"
            style={{
              background: loading ? 'rgba(217,70,239,0.2)' : 'rgba(217,70,239,0.8)',
              border: '2px solid #d946ef',
              color: loading ? '#d946ef' : '#000',
              cursor: loading ? 'not-allowed' : 'pointer',
              boxShadow: loading ? 'none' : '0 0 20px rgba(217,70,239,0.4)',
              transition: 'all 0.2s',
            }}
          >
            {loading ? 'Создаём игру...' : 'Создать игру'}
          </button>
        </div>

        {loading && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-center mt-4 text-xs font-hud uppercase tracking-widest"
            style={{ color: 'rgba(217,70,239,0.6)' }}
          >
            AI генерирует вопросы...
          </motion.p>
        )}
      </motion.div>
    </div>
  );
};

// ============ LOBBY PAGE ============
const LobbyPage = () => {
  const { pin } = useParams();
  const navigate = useNavigate();
  const [game, setGame] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);
  const pollRef = useRef(null);

  const fetchGame = useCallback(async () => {
    if (!pin) return;
    try {
      const sess = storage.load('quizbattle_session');
      const data = await api.getGame(pin, sess?.player_id);
      setGame(data);
      
      if (data.status === 'in_progress') {
        navigate(`/game/${pin}`);
      } else if (data.status === 'expired') {
        toast.error('Лобби истекло!');
        navigate('/');
      }
    } catch (e) {
      if (e.response?.status === 404) {
        toast.error('Игра не найдена');
        navigate('/');
      }
    }
  }, [pin, navigate]);

  useEffect(() => {
    const sess = storage.load('quizbattle_session');
    setSession(sess);
    fetchGame();
    pollRef.current = setInterval(fetchGame, POLL_INTERVAL);
    return () => clearInterval(pollRef.current);
  }, [fetchGame]);

  const handleStart = async () => {
    if (!session?.player_id) return;
    if (!game?.questions_ready) {
      toast.error('Подождите, AI генерирует вопросы...');
      return;
    }
    setLoading(true);
    try {
      await api.startGame(pin, session.player_id);
      toast.success('Игра началась!');
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Ошибка запуска');
    } finally {
      setLoading(false);
    }
  };

  const handleTeamChange = async (newTeam) => {
    if (!session?.player_id) return;
    try {
      await api.changeTeam(pin, session.player_id, newTeam);
      storage.save('quizbattle_session', { ...session, team: newTeam });
      setSession(s => ({ ...s, team: newTeam }));
      await fetchGame();
      toast.success(`Команда изменена на ${newTeam === 'A' ? 'А' : 'Б'}`);
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Ошибка');
    }
  };

  const copyPin = () => {
    navigator.clipboard.writeText(pin);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
    toast.success('PIN скопирован!');
  };

  const copyLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}?pin=${pin}`);
    toast.success('Ссылка скопирована!');
  };

  if (!game) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="font-hud text-white/40 uppercase tracking-widest animate-pulse">Загрузка...</div>
      </div>
    );
  }

  const players = game.players || [];
  const teamA = players.filter(p => p.team === 'A');
  const teamB = players.filter(p => p.team === 'B');
  const isHost = session?.player_id === game.host_id;
  const myPlayer = players.find(p => p.id === session?.player_id);
  const myTeam = myPlayer?.team;

  // Lobby timeout display
  const createdAt = game.created_at ? new Date(game.created_at * 1000) : null;
  const expiresAt = createdAt ? new Date(createdAt.getTime() + 30 * 60 * 1000) : null;
  const timeLeftLobby = expiresAt ? Math.max(0, Math.floor((expiresAt - Date.now()) / 1000)) : null;
  const lobbyMinsLeft = timeLeftLobby ? Math.floor(timeLeftLobby / 60) : 0;

  return (
    <div className="min-h-screen p-4 md:p-8" data-testid="lobby-page">
      <ScanLine />

      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-between mb-8"
        >
          <Logo3D size="small" />
          <div className="flex items-center gap-2">
            <span className="text-xs font-hud uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.3)' }}>
              Лобби истекает через {lobbyMinsLeft} мин
            </span>
          </div>
        </motion.div>

        {/* PIN Code */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.1 }}
          className="hud-card p-8 text-center mb-6"
        >
          <p className="text-xs font-hud uppercase tracking-widest mb-3" style={{ color: 'rgba(255,255,255,0.4)' }}>
            PIN КОД ИГРЫ
          </p>
          <div
            className="pin-display text-6xl md:text-8xl mb-4 cursor-pointer select-all"
            onClick={copyPin}
            data-testid="pin-display"
            title="Нажмите чтобы скопировать"
          >
            {pin}
          </div>
          <div className="flex gap-3 justify-center">
            <button
              data-testid="btn-copy-pin"
              onClick={copyPin}
              className="text-xs font-hud uppercase tracking-wider px-4 py-2"
              style={{
                border: '1px solid rgba(0,243,255,0.3)',
                color: copySuccess ? '#22c55e' : '#00f3ff',
                background: 'transparent',
                cursor: 'pointer',
              }}
            >
              {copySuccess ? 'Скопировано!' : 'Копировать PIN'}
            </button>
            <button
              data-testid="btn-copy-link"
              onClick={copyLink}
              className="text-xs font-hud uppercase tracking-wider px-4 py-2"
              style={{
                border: '1px solid rgba(217,70,239,0.3)',
                color: '#d946ef',
                background: 'transparent',
                cursor: 'pointer',
              }}
            >
              Скопировать ссылку
            </button>
          </div>
          <div className="mt-4 flex items-center justify-center gap-3 text-xs font-hud">
            <span style={{ color: 'rgba(255,255,255,0.3)' }}>Тема:</span>
            <span style={{ color: '#d946ef' }}>{game.topic}</span>
            <span style={{ color: 'rgba(255,255,255,0.2)' }}>|</span>
            <span style={{ color: 'rgba(255,255,255,0.3)' }}>Сложность:</span>
            <span style={{ color: game.difficulty === 'easy' ? '#22c55e' : game.difficulty === 'hard' ? '#ef4444' : '#eab308' }}>
              {game.difficulty === 'easy' ? 'Лёгкий' : game.difficulty === 'medium' ? 'Средний' : 'Сложный'}
            </span>
          </div>
        </motion.div>

        {/* Questions status */}
        {!game.questions_ready && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mb-4 p-4 text-center"
            style={{ border: '1px solid rgba(234,179,8,0.3)', background: 'rgba(234,179,8,0.05)' }}
          >
            <span className="text-xs font-hud uppercase tracking-widest animate-pulse" style={{ color: '#eab308' }}>
              AI генерирует вопросы...
            </span>
          </motion.div>
        )}
        {game.questions_ready && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mb-4 p-3 text-center"
            style={{ border: '1px solid rgba(34,197,94,0.3)', background: 'rgba(34,197,94,0.05)' }}
          >
            <span className="text-xs font-hud uppercase tracking-widest" style={{ color: '#22c55e' }}>
              {game.questions_count} вопросов готово
            </span>
          </motion.div>
        )}

        {/* Team Selection (non-host) */}
        {myPlayer && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
            className="hud-card p-5 mb-6"
          >
            <p className="text-xs font-hud uppercase tracking-widest mb-3" style={{ color: 'rgba(255,255,255,0.4)' }}>
              Ваша команда
            </p>
            <div className="flex gap-3">
              <button
                data-testid="btn-team-a"
                onClick={() => handleTeamChange('A')}
                className="flex-1 py-3 font-hud font-bold uppercase tracking-wider text-sm transition-all"
                style={{
                  border: `2px solid ${myTeam === 'A' ? '#ef4444' : 'rgba(255,255,255,0.1)'}`,
                  background: myTeam === 'A' ? 'rgba(239,68,68,0.2)' : 'transparent',
                  color: myTeam === 'A' ? '#ef4444' : 'rgba(255,255,255,0.4)',
                  cursor: 'pointer',
                  boxShadow: myTeam === 'A' ? '0 0 15px rgba(239,68,68,0.3)' : 'none',
                }}
              >
                Команда А (Красные)
              </button>
              <button
                data-testid="btn-team-b"
                onClick={() => handleTeamChange('B')}
                className="flex-1 py-3 font-hud font-bold uppercase tracking-wider text-sm transition-all"
                style={{
                  border: `2px solid ${myTeam === 'B' ? '#3b82f6' : 'rgba(255,255,255,0.1)'}`,
                  background: myTeam === 'B' ? 'rgba(59,130,246,0.2)' : 'transparent',
                  color: myTeam === 'B' ? '#3b82f6' : 'rgba(255,255,255,0.4)',
                  cursor: 'pointer',
                  boxShadow: myTeam === 'B' ? '0 0 15px rgba(59,130,246,0.3)' : 'none',
                }}
              >
                Команда Б (Синие)
              </button>
            </div>
          </motion.div>
        )}

        {/* Teams */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
          {/* Team A */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 }}
            className="hud-card team-a-card p-6"
            data-testid="team-a-panel"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-hud font-bold uppercase tracking-wider" style={{ color: '#ef4444' }}>
                Команда А
              </h3>
              <span className="text-xs font-hud" style={{ color: 'rgba(255,255,255,0.3)' }}>
                {teamA.length} игроков
              </span>
            </div>
            <div className="space-y-2">
              {teamA.length === 0 && (
                <p className="text-xs font-hud" style={{ color: 'rgba(255,255,255,0.2)' }}>Нет игроков</p>
              )}
              {teamA.map(p => (
                <div
                  key={p.id}
                  className="flex items-center gap-2 p-2"
                  style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}
                  data-testid={`player-${p.id}`}
                >
                  <div className="w-2 h-2 rounded-full" style={{ background: '#ef4444' }} />
                  <span className="font-body text-sm">{p.name}</span>
                  {p.is_host && (
                    <span className="badge ml-auto" style={{ background: 'rgba(217,70,239,0.2)', color: '#d946ef', border: '1px solid rgba(217,70,239,0.3)' }}>
                      Хост
                    </span>
                  )}
                  {p.id === session?.player_id && !p.is_host && (
                    <span className="badge ml-auto" style={{ background: 'rgba(0,243,255,0.1)', color: '#00f3ff', border: '1px solid rgba(0,243,255,0.2)' }}>
                      Вы
                    </span>
                  )}
                </div>
              ))}
            </div>
          </motion.div>

          {/* Team B */}
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 }}
            className="hud-card team-b-card p-6"
            data-testid="team-b-panel"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-hud font-bold uppercase tracking-wider" style={{ color: '#3b82f6' }}>
                Команда Б
              </h3>
              <span className="text-xs font-hud" style={{ color: 'rgba(255,255,255,0.3)' }}>
                {teamB.length} игроков
              </span>
            </div>
            <div className="space-y-2">
              {teamB.length === 0 && (
                <p className="text-xs font-hud" style={{ color: 'rgba(255,255,255,0.2)' }}>Нет игроков</p>
              )}
              {teamB.map(p => (
                <div
                  key={p.id}
                  className="flex items-center gap-2 p-2"
                  style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}
                  data-testid={`player-${p.id}`}
                >
                  <div className="w-2 h-2 rounded-full" style={{ background: '#3b82f6' }} />
                  <span className="font-body text-sm">{p.name}</span>
                  {p.is_host && (
                    <span className="badge ml-auto" style={{ background: 'rgba(217,70,239,0.2)', color: '#d946ef', border: '1px solid rgba(217,70,239,0.3)' }}>
                      Хост
                    </span>
                  )}
                  {p.id === session?.player_id && !p.is_host && (
                    <span className="badge ml-auto" style={{ background: 'rgba(0,243,255,0.1)', color: '#00f3ff', border: '1px solid rgba(0,243,255,0.2)' }}>
                      Вы
                    </span>
                  )}
                </div>
              ))}
            </div>
          </motion.div>
        </div>

        {/* Start button (host only) */}
        {isHost && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="text-center"
          >
            <button
              data-testid="btn-start-game"
              onClick={handleStart}
              disabled={loading || !game.questions_ready}
              className="px-16 py-5 font-hud font-bold text-xl uppercase tracking-widest"
              style={{
                background: (!game.questions_ready || loading) ? 'rgba(217,70,239,0.1)' : 'rgba(217,70,239,0.8)',
                border: '2px solid #d946ef',
                color: (!game.questions_ready || loading) ? '#d946ef' : '#000',
                cursor: (!game.questions_ready || loading) ? 'not-allowed' : 'pointer',
                boxShadow: (!game.questions_ready || loading) ? 'none' : '0 0 30px rgba(217,70,239,0.5)',
                transition: 'all 0.3s',
              }}
            >
              {loading ? 'Запуск...' : !game.questions_ready ? 'Генерация вопросов...' : 'Начать игру'}
            </button>
            <p className="text-xs font-hud mt-3 uppercase tracking-wider" style={{ color: 'rgba(255,255,255,0.2)' }}>
              Только хост может начать игру
            </p>
          </motion.div>
        )}

        {!isHost && (
          <div className="text-center p-6">
            <p className="text-sm font-hud uppercase tracking-widest animate-pulse" style={{ color: 'rgba(255,255,255,0.3)' }}>
              Ожидание хоста...
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

// ============ GAME PAGE ============
const GamePage = () => {
  const { pin } = useParams();
  const navigate = useNavigate();
  const [game, setGame] = useState(null);
  const [session, setSession] = useState(null);
  const [selectedAnswer, setSelectedAnswer] = useState(null);
  const [answerResult, setAnswerResult] = useState(null); // { is_correct, points, correct_answer }
  const [timeLeft, setTimeLeft] = useState(30);
  const [isAnswering, setIsAnswering] = useState(false);
  const pollRef = useRef(null);
  const timerRef = useRef(null);
  const lastQuestionRef = useRef(null);

  const fetchGame = useCallback(async () => {
    if (!pin) return;
    try {
      const sess = storage.load('quizbattle_session');
      const data = await api.getGame(pin, sess?.player_id);
      
      setGame(prev => {
        // Detect question change → reset state
        const newQIdx = data.current_question_index;
        if (prev && newQIdx !== prev.current_question_index) {
          setSelectedAnswer(null);
          setAnswerResult(null);
          setIsAnswering(false);
        }
        return data;
      });
      
      if (data.status === 'completed') {
        clearInterval(pollRef.current);
        navigate(`/results/${pin}`);
        return;
      }

      // Update timer
      if (data.question_started_at) {
        const elapsed = Date.now() / 1000 - data.question_started_at;
        const left = Math.max(0, Math.floor(30 - elapsed));
        setTimeLeft(left);
      }

      // Auto advance if needed
      if (data.status === 'in_progress') {
        await api.autoAdvance(pin);
      }
      
    } catch (e) {
      if (e.response?.status === 404) {
        toast.error('Игра не найдена');
        navigate('/');
      }
    }
  }, [pin, navigate]);

  useEffect(() => {
    const sess = storage.load('quizbattle_session');
    if (!sess?.pin) {
      navigate('/');
      return;
    }
    setSession(sess);
    fetchGame();
    pollRef.current = setInterval(fetchGame, POLL_INTERVAL);
    return () => {
      clearInterval(pollRef.current);
      clearInterval(timerRef.current);
    };
  }, [fetchGame, navigate]);

  // Heartbeat
  useEffect(() => {
    if (!session?.player_id) return;
    const hb = setInterval(() => {
      api.heartbeat(pin, session.player_id).catch(() => {});
    }, 5000);
    return () => clearInterval(hb);
  }, [pin, session]);

  const handleAnswer = async (idx) => {
    if (!session?.player_id || selectedAnswer !== null || isAnswering) return;
    if (!game?.current_question) return;
    
    const myPlayer = game.players?.find(p => p.id === session.player_id);
    if (!myPlayer) return;
    if (myPlayer.team !== game.current_team) return; // Not your turn

    setIsAnswering(true);
    setSelectedAnswer(idx);
    
    try {
      const result = await api.submitAnswer(pin, {
        player_id: session.player_id,
        answer_index: idx,
      });
      setAnswerResult(result);
    } catch (e) {
      const msg = e.response?.data?.detail || 'Ошибка ответа';
      toast.error(msg);
      setSelectedAnswer(null);
    } finally {
      setIsAnswering(false);
    }
  };

  if (!game) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="font-hud text-white/40 uppercase tracking-widest animate-pulse">Загрузка...</div>
      </div>
    );
  }

  const myPlayer = game.players?.find(p => p.id === session?.player_id);
  const isMyTurn = myPlayer?.team === game.current_team;
  const currentQ = game.current_question;
  const teamAScore = game.teams?.A?.score || 0;
  const teamBScore = game.teams?.B?.score || 0;
  const isHost = session?.player_id === game.host_id;

  const getAnswerBtnStyle = (idx) => {
    if (answerResult && (selectedAnswer === idx || answerResult.correct_answer === idx)) {
      if (idx === answerResult.correct_answer) return 'correct';
      if (idx === selectedAnswer && !answerResult.is_correct) return 'wrong';
    }
    if (selectedAnswer === idx && !answerResult) return 'selected';
    if (currentQ?.answered) {
      if (idx === currentQ.correct) return 'correct';
    }
    return '';
  };

  const totalQuestions = game.total_questions || 10;
  const questionsAnswered = (game.questions_asked_A || 0) + (game.questions_asked_B || 0);

  return (
    <div className="min-h-screen p-4 md:p-6" data-testid="game-page">
      <ScanLine />

      {/* Header - Scoreboard */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="grid grid-cols-3 gap-4 mb-6 max-w-4xl mx-auto"
      >
        {/* Team A Score */}
        <div
          className="hud-card team-a-card p-4 text-center"
          data-testid="score-team-a"
          style={{ borderColor: isMyTurn && myPlayer?.team === 'A' ? '#ef4444' : undefined }}
        >
          <p className="text-xs font-hud uppercase tracking-widest mb-1" style={{ color: '#ef4444' }}>Команда А</p>
          <div className="score-display" style={{ color: '#ef4444', textShadow: '0 0 20px rgba(239,68,68,0.5)' }}>
            {teamAScore}
          </div>
        </div>

        {/* Center - Progress */}
        <div className="hud-card p-3 text-center flex flex-col justify-center">
          <Logo3D size="small" />
          <p className="text-xs font-hud mt-1" style={{ color: 'rgba(255,255,255,0.3)' }}>
            {questionsAnswered}/{totalQuestions}
          </p>
        </div>

        {/* Team B Score */}
        <div
          className="hud-card team-b-card p-4 text-center"
          data-testid="score-team-b"
          style={{ borderColor: isMyTurn && myPlayer?.team === 'B' ? '#3b82f6' : undefined }}
        >
          <p className="text-xs font-hud uppercase tracking-widest mb-1" style={{ color: '#3b82f6' }}>Команда Б</p>
          <div className="score-display" style={{ color: '#3b82f6', textShadow: '0 0 20px rgba(59,130,246,0.5)' }}>
            {teamBScore}
          </div>
        </div>
      </motion.div>

      {/* Main game area */}
      <div className="max-w-4xl mx-auto">
        {/* Team turn indicator */}
        <motion.div
          key={`turn-${game.current_team}`}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="hud-card p-4 mb-4 text-center"
          style={{
            borderColor: game.current_team === 'A' ? 'rgba(239,68,68,0.4)' : 'rgba(59,130,246,0.4)',
          }}
          data-testid="team-turn-indicator"
        >
          <span
            className="team-indicator text-lg"
            style={{ color: game.current_team === 'A' ? '#ef4444' : '#3b82f6' }}
          >
            {isMyTurn ? 'ВАШ ХОД!' : `Ходит Команда ${game.current_team === 'A' ? 'А' : 'Б'}`}
          </span>
        </motion.div>

        {currentQ ? (
          <AnimatePresence mode="wait">
            <motion.div
              key={`question-${game.current_question_index}`}
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -30 }}
              transition={{ duration: 0.3 }}
            >
              {/* Timer */}
              <div className="hud-card p-4 mb-4">
                <TimerBar timeLeft={timeLeft} total={30} />
              </div>

              {/* Question */}
              <div className="hud-card p-6 mb-4" data-testid="question-card">
                <div className="flex items-start gap-4">
                  <span
                    className="font-game text-2xl font-bold flex-shrink-0"
                    style={{ color: 'rgba(217,70,239,0.6)' }}
                  >
                    Q{(game.current_question_index || 0) + 1}
                  </span>
                  <p className="text-lg md:text-xl font-body leading-relaxed" data-testid="question-text">
                    {currentQ.question}
                  </p>
                </div>
              </div>

              {/* Answer options */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4" data-testid="answer-options">
                {(currentQ.options || []).map((option, idx) => {
                  const btnClass = getAnswerBtnStyle(idx);
                  const disabled = !isMyTurn || selectedAnswer !== null || currentQ.answered || timeLeft === 0;
                  const labels = ['A', 'B', 'C', 'D'];
                  return (
                    <motion.button
                      key={idx}
                      whileHover={!disabled ? { x: 4 } : {}}
                      whileTap={!disabled ? { scale: 0.98 } : {}}
                      onClick={() => handleAnswer(idx)}
                      disabled={disabled}
                      className={`answer-btn p-4 flex items-center gap-3 w-full ${btnClass}`}
                      style={{ opacity: disabled && !btnClass ? 0.5 : 1 }}
                      data-testid={`answer-btn-${idx}`}
                    >
                      <span
                        className="font-game text-lg font-bold w-8 flex-shrink-0 text-center"
                        style={{ color: btnClass === 'correct' ? '#22c55e' : btnClass === 'wrong' ? '#ef4444' : 'rgba(217,70,239,0.7)' }}
                      >
                        {labels[idx]}
                      </span>
                      <span className="font-body text-left">{option}</span>
                    </motion.button>
                  );
                })}
              </div>

              {/* Answer feedback */}
              <AnimatePresence>
                {answerResult && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="hud-card p-5 text-center mb-4"
                    style={{
                      borderColor: answerResult.is_correct ? 'rgba(34,197,94,0.5)' : 'rgba(239,68,68,0.5)',
                      background: answerResult.is_correct ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
                    }}
                    data-testid="answer-feedback"
                  >
                    <p className="font-hud font-bold text-xl uppercase tracking-wider"
                       style={{ color: answerResult.is_correct ? '#22c55e' : '#ef4444' }}>
                      {answerResult.is_correct ? 'ПРАВИЛЬНО!' : 'НЕВЕРНО!'}
                    </p>
                    {answerResult.is_correct && answerResult.points > 1 && (
                      <p className="text-xs font-hud mt-1" style={{ color: '#eab308' }}>
                        +{answerResult.points} очков (бонус за скорость!)
                      </p>
                    )}
                    {!isMyTurn && (
                      <p className="text-xs font-hud mt-2" style={{ color: 'rgba(255,255,255,0.4)' }}>
                        Следующий вопрос...
                      </p>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Non-active team waiting */}
              {!isMyTurn && (
                <div className="text-center p-4">
                  <p className="text-sm font-hud uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.3)' }}>
                    Ваша команда отдыхает...
                  </p>
                </div>
              )}

              {/* Host next button */}
              {isHost && (currentQ.answered || timeLeft === 0) && (
                <div className="text-center mt-4">
                  <button
                    data-testid="btn-next-question"
                    onClick={() => api.nextQuestion(pin, session.player_id)}
                    className="px-8 py-3 font-hud font-bold uppercase tracking-wider"
                    style={{
                      border: '2px solid #d946ef',
                      color: '#000',
                      background: 'rgba(217,70,239,0.8)',
                      cursor: 'pointer',
                    }}
                  >
                    Следующий вопрос →
                  </button>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        ) : (
          <div className="hud-card p-12 text-center">
            <p className="font-hud text-lg uppercase tracking-widest animate-pulse" style={{ color: 'rgba(255,255,255,0.3)' }}>
              Подготовка вопроса...
            </p>
          </div>
        )}

        {/* Player list mini */}
        <div className="mt-6 grid grid-cols-2 gap-3">
          {(game.players || []).map(p => (
            <div
              key={p.id}
              className="flex items-center gap-2 p-2 text-xs"
              style={{
                background: 'rgba(255,255,255,0.02)',
                border: `1px solid ${p.team === 'A' ? 'rgba(239,68,68,0.2)' : 'rgba(59,130,246,0.2)'}`,
              }}
              data-testid={`mini-player-${p.id}`}
            >
              <TeamBadge team={p.team} />
              <span className="font-body truncate">{p.name}</span>
              <span className="ml-auto font-game font-bold" style={{ color: p.team === 'A' ? '#ef4444' : '#3b82f6' }}>
                {p.score}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ============ RESULTS PAGE ============
const ResultsPage = () => {
  const { pin } = useParams();
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [game, setGame] = useState(null);

  useEffect(() => {
    const load = async () => {
      try {
        const [s, g] = await Promise.all([
          api.getStats(pin),
          api.getGame(pin),
        ]);
        setStats(s);
        setGame(g);
        
        // Confetti
        if (window.confetti) {
          window.confetti({ particleCount: 150, spread: 80, origin: { y: 0.6 } });
        }
      } catch (e) {
        console.error(e);
      }
    };
    load();
  }, [pin]);

  const handleNewGame = () => {
    storage.clear('quizbattle_session');
    navigate('/');
  };

  if (!stats) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="font-hud text-white/40 uppercase tracking-widest animate-pulse">Загрузка результатов...</div>
      </div>
    );
  }

  const winnerLabel = stats.winner === 'draw' ? 'НИЧЬЯ!' :
    stats.winner === 'A' ? 'КОМАНДА А ПОБЕДИЛА!' : 'КОМАНДА Б ПОБЕДИЛА!';
  const winnerColor = stats.winner === 'A' ? '#ef4444' : stats.winner === 'B' ? '#3b82f6' : '#eab308';

  const duration = stats.duration_seconds ? `${Math.floor(stats.duration_seconds / 60)}м ${Math.floor(stats.duration_seconds % 60)}с` : 'N/A';

  return (
    <div className="min-h-screen p-6" data-testid="results-page">
      <ScanLine />
      
      <div className="max-w-3xl mx-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 200 }}
          className="text-center mb-8"
        >
          <Logo3D size="medium" />
          <h1
            className="font-game text-4xl md:text-6xl mt-6 uppercase"
            style={{ color: winnerColor, textShadow: `0 0 30px ${winnerColor}` }}
            data-testid="winner-display"
          >
            {winnerLabel}
          </h1>
        </motion.div>

        {/* Team Scores */}
        <div className="grid grid-cols-2 gap-4 mb-8">
          <motion.div
            initial={{ opacity: 0, x: -30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 }}
            className="hud-card team-a-card p-6 text-center"
            data-testid="final-score-a"
          >
            <p className="font-hud uppercase tracking-wider mb-2" style={{ color: '#ef4444' }}>Команда А</p>
            <div className="score-display" style={{ color: '#ef4444', textShadow: '0 0 20px rgba(239,68,68,0.5)' }}>
              {stats.teams?.A?.score || 0}
            </div>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 }}
            className="hud-card team-b-card p-6 text-center"
            data-testid="final-score-b"
          >
            <p className="font-hud uppercase tracking-wider mb-2" style={{ color: '#3b82f6' }}>Команда Б</p>
            <div className="score-display" style={{ color: '#3b82f6', textShadow: '0 0 20px rgba(59,130,246,0.5)' }}>
              {stats.teams?.B?.score || 0}
            </div>
          </motion.div>
        </div>

        {/* Stats */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="hud-card p-6 mb-6"
          data-testid="player-stats"
        >
          <h3 className="font-hud font-bold uppercase tracking-wider mb-4" style={{ color: 'rgba(255,255,255,0.6)' }}>
            Статистика игроков
          </h3>
          <div className="space-y-3">
            {stats.players?.map((p, i) => (
              <div
                key={p.id}
                className="flex items-center gap-3 p-3"
                style={{
                  background: i === 0 ? 'rgba(217,70,239,0.1)' : 'rgba(255,255,255,0.02)',
                  border: `1px solid ${p.team === 'A' ? 'rgba(239,68,68,0.2)' : 'rgba(59,130,246,0.2)'}`,
                }}
              >
                <span className="font-game text-lg w-6 text-center" style={{ color: i === 0 ? '#d946ef' : 'rgba(255,255,255,0.3)' }}>
                  {i + 1}
                </span>
                <TeamBadge team={p.team} />
                <span className="font-body flex-1">{p.name}</span>
                <div className="text-right">
                  <div className="font-game font-bold" style={{ color: p.team === 'A' ? '#ef4444' : '#3b82f6' }}>
                    {p.score} очков
                  </div>
                  <div className="text-xs font-hud" style={{ color: 'rgba(255,255,255,0.3)' }}>
                    {p.correct_answers}/{p.total_answers} ответов
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 pt-4 flex gap-6 text-xs font-hud" style={{ borderTop: '1px solid rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.3)' }}>
            <span>Тема: {stats.topic}</span>
            <span>Вопросов: {stats.total_questions}</span>
            <span>Время: {duration}</span>
          </div>
        </motion.div>

        <div className="flex gap-4 justify-center">
          <button
            data-testid="btn-new-game"
            onClick={handleNewGame}
            className="btn-neon px-10 py-4 text-lg"
          >
            Новая игра
          </button>
        </div>
      </div>
    </div>
  );
};

// ============ APP ============
function App() {
  // Load canvas-confetti
  useEffect(() => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.4/dist/confetti.browser.min.js';
    document.head.appendChild(script);
  }, []);

  return (
    <div className="App">
      <BrowserRouter>
        <Toaster
          position="top-right"
          theme="dark"
          toastOptions={{
            style: {
              background: '#0a0a0a',
              border: '1px solid rgba(217,70,239,0.3)',
              color: '#f0f0f0',
              fontFamily: 'Chakra Petch, sans-serif',
            },
          }}
        />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/create" element={<CreateGamePage />} />
          <Route path="/lobby/:pin" element={<LobbyPage />} />
          <Route path="/game/:pin" element={<GamePage />} />
          <Route path="/results/:pin" element={<ResultsPage />} />
        </Routes>
      </BrowserRouter>
    </div>
  );
}

export default App;
