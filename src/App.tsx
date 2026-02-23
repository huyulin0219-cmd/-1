/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Trophy, Skull, Info, Play, RotateCcw, Zap, ZapOff, Bomb, Cake, Mountain } from 'lucide-react';

// Constants
const GRID_SIZE = 20;
const MAP_SIZE = 400;
const CELL_COUNT = MAP_SIZE / GRID_SIZE;
const INITIAL_LENGTH = 16;
const MOVE_INTERVAL = 300;
const IDLE_LIMIT = 5000;
const PAUSE_DURATION = 5000;
const FINISH_ZONE_SIZE = MAP_SIZE / 10; // 40px

type Point = { x: number; y: number };
type GameItem = { x: number; y: number; type: 'trap' | 'shrink' };
type GameStatus = 'rules' | 'playing' | 'won' | 'lost';

export default function App() {
  // Game State
  const [snake, setSnake] = useState<Point[]>([]);
  const [direction, setDirection] = useState<Point>({ x: 0, y: 0 });
  const [score, setScore] = useState(0);
  const [borderHits, setBorderHits] = useState(3);
  const [items, setItems] = useState<GameItem[]>([]);
  const [status, setStatus] = useState<GameStatus>('rules');
  const [pauseUsed, setPauseUsed] = useState(false);
  const [pauseActive, setPauseActive] = useState(false);
  const [lastMoveTime, setLastMoveTime] = useState(Date.now());
  const [message, setMessage] = useState('');

  // Derived state
  const boundaryPadding = Math.min(7, Math.floor((INITIAL_LENGTH - snake.length) / 2));
  const trapCount = 3 + Math.floor((INITIAL_LENGTH - snake.length) / 4);

  // Refs for stable game loop
  const directionRef = useRef<Point>({ x: 0, y: 0 });
  const statusRef = useRef<GameStatus>('rules');
  const itemsRef = useRef<GameItem[]>([]);
  const pauseActiveRef = useRef(false);
  const snakeRef = useRef<Point[]>([]);

  // Sync refs with state
  useEffect(() => { directionRef.current = direction; }, [direction]);
  useEffect(() => { statusRef.current = status; }, [status]);
  useEffect(() => { itemsRef.current = items; }, [items]);
  useEffect(() => { pauseActiveRef.current = pauseActive; }, [pauseActive]);
  useEffect(() => { snakeRef.current = snake; }, [snake]);

  // Refs for timers
  const gameLoopRef = useRef<NodeJS.Timeout | null>(null);
  const idleTimerRef = useRef<NodeJS.Timeout | null>(null);
  const pauseTimerRef = useRef<NodeJS.Timeout | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const spawnItem = useCallback((type: 'trap' | 'shrink') => {
    const padding = Math.min(7, Math.floor((INITIAL_LENGTH - snakeRef.current.length) / 2));
    const playableCells = CELL_COUNT - padding * 2;
    const newItem: GameItem = {
      x: padding + Math.floor(Math.random() * playableCells),
      y: padding + Math.floor(Math.random() * playableCells),
      type
    };
    setItems(prev => [...prev, newItem]);
  }, []);

  const generateItems = useCallback(() => {
    const padding = Math.min(7, Math.floor((INITIAL_LENGTH - snakeRef.current.length) / 2));
    const playableCells = CELL_COUNT - padding * 2;
    const currentTrapCount = 3 + Math.floor((INITIAL_LENGTH - snakeRef.current.length) / 4);
    
    const newItems: GameItem[] = [];
    for (let i = 0; i < currentTrapCount; i++) {
      newItems.push({
        x: padding + Math.floor(Math.random() * playableCells),
        y: padding + Math.floor(Math.random() * playableCells),
        type: 'trap'
      });
    }
    newItems.push({
      x: padding + Math.floor(Math.random() * playableCells),
      y: padding + Math.floor(Math.random() * playableCells),
      type: 'shrink'
    });
    setItems(newItems);
  }, []);

  const lastProcessedDirection = useRef<Point>({ x: 0, y: 0 });

  // Clean up items outside boundary when it shrinks
  useEffect(() => {
    if (status !== 'playing') return;
    
    setItems(prev => {
      const filtered = prev.filter(item => 
        item.x >= boundaryPadding && 
        item.x < CELL_COUNT - boundaryPadding && 
        item.y >= boundaryPadding && 
        item.y < CELL_COUNT - boundaryPadding
      );
      
      const hasShrink = filtered.some(i => i.type === 'shrink');
      if (filtered.length === 0 && status === 'playing') {
        generateItems();
        return prev; // generateItems will call setItems
      }
      
      return filtered;
    });
  }, [boundaryPadding, status, generateItems]);

  // Initialize Game
  const initGame = useCallback(() => {
    const centerX = Math.floor(CELL_COUNT / 2);
    const centerY = Math.floor(CELL_COUNT / 2);
    const initialSnake: Point[] = [];
    for (let i = 0; i < INITIAL_LENGTH; i++) {
      initialSnake.push({ x: centerX, y: centerY + i });
    }
    setSnake(initialSnake);
    setDirection({ x: 0, y: 0 });
    lastProcessedDirection.current = { x: 0, y: 0 };
    setScore(0);
    setBorderHits(3);
    setPauseUsed(false);
    setPauseActive(false);
    setLastMoveTime(Date.now());
    setStatus('playing');
    setMessage('');
    
    // Initial items
    generateItems();
  }, [generateItems]);

  // Movement Logic
  const moveSnake = useCallback(() => {
    if (statusRef.current !== 'playing') return;
    const dir = directionRef.current;
    if (dir.x === 0 && dir.y === 0) return;

    setSnake(prevSnake => {
      if (prevSnake.length === 0) return prevSnake;
      
      const head = prevSnake[0];
      const newHead = { x: head.x + dir.x, y: head.y + dir.y };
      
      const padding = Math.min(7, Math.floor((INITIAL_LENGTH - prevSnake.length) / 2));

      // Prevent 180 turns (double check)
      if (prevSnake.length > 1 && newHead.x === prevSnake[1].x && newHead.y === prevSnake[1].y) {
        return prevSnake;
      }

      // 1. Check Border Collision
      if (newHead.x < padding || newHead.x >= CELL_COUNT - padding || newHead.y < padding || newHead.y >= CELL_COUNT - padding) {
        setBorderHits(prev => {
          const next = prev - 1;
          if (next <= 0) {
            setStatus('lost');
            setMessage('撞击边界次数过多！');
          }
          return next;
        });
        setScore(prev => prev - 10);
        
        // Penalty: Add segment
        const nextSnake = [...prevSnake];
        const tail = nextSnake[nextSnake.length - 1];
        nextSnake.push({ ...tail });
        
        if (nextSnake.length > INITIAL_LENGTH) {
          setStatus('lost');
          setMessage('蛇身过长！');
        }
        return nextSnake;
      }

      let segments = [...prevSnake];
      let scoreChange = 0;
      let grow = false;
      let shrinkCount = 0;

      // 2. Check Self Collision (Shortening)
      const bodyIndex = segments.findIndex((seg, index) => index > 0 && seg.x === newHead.x && seg.y === newHead.y);
      let selfHit = false;
      if (bodyIndex !== -1 && !pauseActiveRef.current) {
        segments.splice(bodyIndex, 1);
        selfHit = true;
        scoreChange += 10;
      }

      // 3. Check Items
      const currentItems = itemsRef.current;
      const itemIndex = currentItems.findIndex(item => item.x === newHead.x && item.y === newHead.y);
      if (itemIndex !== -1) {
        const item = currentItems[itemIndex];
        if (item.type === 'trap') {
          grow = true;
          scoreChange -= 15;
          setTimeout(() => spawnItem('trap'), 1000);
        } else {
          shrinkCount = 1;
          scoreChange += 20;
          setTimeout(() => spawnItem('shrink'), 3000);
        }
        setItems(prev => prev.filter((_, i) => i !== itemIndex));
      }

      // 4. Construct next snake state
      // Start with head + remaining segments
      let resultSnake = [newHead, ...segments];
      
      if (grow) {
        // Net +1: Added head, kept tail.
      } else if (shrinkCount > 0) {
        // Net -1: Added head, remove 2 from end.
        resultSnake = resultSnake.slice(0, Math.max(1, resultSnake.length - 2));
      } else if (selfHit) {
        // Net -1: Added head, removed body part, remove tail.
        resultSnake = resultSnake.slice(0, Math.max(1, resultSnake.length - 1));
      } else {
        // Normal move: Net 0. Added head, remove tail.
        resultSnake = resultSnake.slice(0, Math.max(1, resultSnake.length - 1));
      }

      // Update score and check loss
      if (scoreChange !== 0) {
        setScore(prev => {
          const next = prev + scoreChange;
          if (next < 0) {
            setStatus('lost');
            setMessage('得分低于0！');
          }
          return next;
        });
      }

      // Check Win Condition
      const currentPadding = Math.min(7, Math.floor((INITIAL_LENGTH - resultSnake.length) / 2));
      const isAtFinish = newHead.x >= CELL_COUNT - currentPadding - 2 && newHead.y >= CELL_COUNT - currentPadding - 2;
      if (resultSnake.length === 1 && isAtFinish) {
        setStatus('won');
      }

      // Check Loss Condition: Length > 5
      if (resultSnake.length > INITIAL_LENGTH) {
        setStatus('lost');
        setMessage('蛇身过长！');
      }

      lastProcessedDirection.current = dir;
      return resultSnake;
    });

    setLastMoveTime(Date.now());
  }, [spawnItem]);

  // Stable Game Loop
  useEffect(() => {
    const interval = setInterval(() => {
      moveSnake();
    }, MOVE_INTERVAL);
    gameLoopRef.current = interval;
    return () => clearInterval(interval);
  }, [moveSnake]);

  // Idle Timer
  useEffect(() => {
    if (status !== 'playing') return;

    const checkIdle = () => {
      if (Date.now() - lastMoveTime > IDLE_LIMIT) {
        setSnake(prev => {
          const newSnake = [...prev];
          const tail = newSnake[newSnake.length - 1];
          newSnake.push({ ...tail });
          if (newSnake.length > INITIAL_LENGTH) {
            setStatus('lost');
            setMessage('长时间未移动，蛇身自动增长导致失败！');
          }
          return newSnake;
        });
        setLastMoveTime(Date.now()); // Reset timer after penalty
      }
    };

    idleTimerRef.current = setInterval(checkIdle, 1000);
    return () => {
      if (idleTimerRef.current) clearInterval(idleTimerRef.current);
    };
  }, [status, lastMoveTime]);

  // Input Handling
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (status !== 'playing') return;

      const lastDir = lastProcessedDirection.current;

      switch (e.key) {
        case 'ArrowUp': 
          if (lastDir.y !== 1) setDirection({ x: 0, y: -1 }); 
          break;
        case 'ArrowDown': 
          if (lastDir.y !== -1) setDirection({ x: 0, y: 1 }); 
          break;
        case 'ArrowLeft': 
          if (lastDir.x !== 1) setDirection({ x: -1, y: 0 }); 
          break;
        case 'ArrowRight': 
          if (lastDir.x !== -1) setDirection({ x: 1, y: 0 }); 
          break;
        case ' ':
          if (!pauseUsed) {
            setPauseActive(true);
            setPauseUsed(true);
            pauseTimerRef.current = setTimeout(() => {
              setPauseActive(false);
            }, PAUSE_DURATION);
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [status, pauseUsed]);

  // Rendering
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear with forest floor color
    ctx.fillStyle = '#1a2e1a'; // Deep forest green
    ctx.fillRect(0, 0, MAP_SIZE, MAP_SIZE);

    // Subtle grass/moss texture
    ctx.strokeStyle = '#2d4a2d';
    ctx.lineWidth = 1;
    for (let i = 0; i < MAP_SIZE; i += 40) {
      for (let j = 0; j < MAP_SIZE; j += 40) {
        ctx.beginPath();
        ctx.moveTo(i + 10, j + 10);
        ctx.lineTo(i + 15, j + 5);
        ctx.stroke();
      }
    }

    // Draw Boundary Padding (Dense Foliage)
    const padding = Math.min(7, Math.floor((INITIAL_LENGTH - snake.length) / 2));
    if (padding > 0) {
      ctx.fillStyle = '#0a140a'; // Darker foliage
      // Top
      ctx.fillRect(0, 0, MAP_SIZE, padding * GRID_SIZE);
      // Bottom
      ctx.fillRect(0, MAP_SIZE - padding * GRID_SIZE, MAP_SIZE, padding * GRID_SIZE);
      // Left
      ctx.fillRect(0, padding * GRID_SIZE, padding * GRID_SIZE, MAP_SIZE - 2 * padding * GRID_SIZE);
      // Right
      ctx.fillRect(MAP_SIZE - padding * GRID_SIZE, padding * GRID_SIZE, padding * GRID_SIZE, MAP_SIZE - 2 * padding * GRID_SIZE);
      
      // Leafy border effect
      ctx.strokeStyle = '#1e3a1e';
      ctx.lineWidth = 2;
      ctx.strokeRect(padding * GRID_SIZE, padding * GRID_SIZE, MAP_SIZE - 2 * padding * GRID_SIZE, MAP_SIZE - 2 * padding * GRID_SIZE);
    }

    // Finish Zone (Cave)
    const finishX = (CELL_COUNT - padding - 2) * GRID_SIZE;
    const finishY = (CELL_COUNT - padding - 2) * GRID_SIZE;
    
    // Draw Cave
    ctx.save();
    ctx.shadowBlur = 15;
    ctx.shadowColor = '#fbbf24';
    ctx.fillStyle = '#2d2d2d';
    ctx.beginPath();
    ctx.arc(finishX + GRID_SIZE, finishY + GRID_SIZE, GRID_SIZE * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(finishX + GRID_SIZE, finishY + GRID_SIZE, GRID_SIZE * 0.6, 0, Math.PI * 2);
    ctx.fill();

    // Items
    items.forEach(item => {
      ctx.font = `${GRID_SIZE}px serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (item.type === 'trap') {
        ctx.fillText('💣', item.x * GRID_SIZE + GRID_SIZE / 2, item.y * GRID_SIZE + GRID_SIZE / 2 + 2);
      } else {
        ctx.fillText('🍰', item.x * GRID_SIZE + GRID_SIZE / 2, item.y * GRID_SIZE + GRID_SIZE / 2 + 2);
      }
    });

    // Realistic Snake Rendering
    snake.forEach((seg, index) => {
      ctx.save();
      const centerX = seg.x * GRID_SIZE + GRID_SIZE / 2;
      const centerY = seg.y * GRID_SIZE + GRID_SIZE / 2;
      const radius = GRID_SIZE / 2 - 1;

      if (index === 0) {
        // Head
        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius + 2, 0, Math.PI * 2);
        ctx.fill();
        
        // Eyes
        ctx.fillStyle = 'white';
        const eyeOffset = 4;
        ctx.beginPath();
        ctx.arc(centerX - eyeOffset, centerY - eyeOffset, 3, 0, Math.PI * 2);
        ctx.arc(centerX + eyeOffset, centerY - eyeOffset, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'black';
        ctx.beginPath();
        ctx.arc(centerX - eyeOffset, centerY - eyeOffset, 1.5, 0, Math.PI * 2);
        ctx.arc(centerX + eyeOffset, centerY - eyeOffset, 1.5, 0, Math.PI * 2);
        ctx.fill();

        // Tongue (if moving)
        if (direction.x !== 0 || direction.y !== 0) {
          ctx.strokeStyle = '#fb7185';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(centerX, centerY);
          const tongueLen = radius + 8;
          ctx.lineTo(centerX + direction.x * tongueLen, centerY + direction.y * tongueLen);
          ctx.stroke();
        }
      } else {
        // Body segments
        const alpha = 1 - (index / snake.length) * 0.5;
        ctx.globalAlpha = pauseActive ? 0.4 : alpha;
        
        // Gradient for organic look
        const grad = ctx.createRadialGradient(centerX, centerY, 2, centerX, centerY, radius);
        grad.addColorStop(0, '#86efac');
        grad.addColorStop(1, '#22c55e');
        ctx.fillStyle = grad;
        
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
        ctx.fill();

        // Subtle scales pattern
        ctx.strokeStyle = 'rgba(0,0,0,0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius - 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    });

    // Vignette effect
    const vignette = ctx.createRadialGradient(MAP_SIZE / 2, MAP_SIZE / 2, MAP_SIZE / 3, MAP_SIZE / 2, MAP_SIZE / 2, MAP_SIZE / 1.5);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, MAP_SIZE, MAP_SIZE);

  }, [snake, items, pauseActive, direction]);

  const getRating = (s: number) => {
    if (s >= 100) return 'S';
    if (s >= 80) return 'A';
    if (s >= 60) return 'B';
    return 'C';
  };

  return (
    <div className="min-h-screen bg-[#0a140a] flex flex-col items-center justify-center p-4 font-sans text-stone-100">
      {/* Header / Status Bar */}
      <div className="w-full max-w-[400px] bg-[#1a2e1a] rounded-t-3xl shadow-2xl border-x border-t border-emerald-900/50 p-5 flex justify-between items-center text-sm font-medium">
        <div className="flex flex-col">
          <span className="text-emerald-500 uppercase text-[10px] font-bold tracking-[0.2em]">Score</span>
          <span className="text-2xl font-display font-bold text-emerald-50">{score}</span>
        </div>
        <div className="flex flex-col items-center">
          <span className="text-emerald-500 uppercase text-[10px] font-bold tracking-[0.2em]">Length</span>
          <span className="text-2xl font-display font-bold text-emerald-50">{snake.length}/{INITIAL_LENGTH}</span>
        </div>
        <div className="flex flex-col items-center">
          <span className="text-emerald-500 uppercase text-[10px] font-bold tracking-[0.2em]">Hits</span>
          <span className="text-2xl font-display font-bold text-emerald-50">{borderHits}</span>
        </div>
        <div className="flex flex-col items-end">
          <span className="text-emerald-500 uppercase text-[10px] font-bold tracking-[0.2em]">Skill</span>
          {pauseActive ? (
            <Zap className="w-6 h-6 text-amber-400 animate-pulse" />
          ) : pauseUsed ? (
            <ZapOff className="w-6 h-6 text-emerald-900" />
          ) : (
            <Zap className="w-6 h-6 text-emerald-600" />
          )}
        </div>
      </div>

      {/* Game Canvas */}
      <div className="relative border-[12px] border-[#2d1b0d] rounded-b-3xl shadow-[0_0_50px_rgba(0,0,0,0.5)] overflow-hidden">
        <canvas
          ref={canvasRef}
          width={MAP_SIZE}
          height={MAP_SIZE}
          className="block"
        />
        
        {/* Modals */}
        <AnimatePresence>
          {status === 'rules' && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-[#0a140a]/95 backdrop-blur-md flex flex-col items-center justify-center p-4 text-center"
            >
              {/* Fun Snake Graphic */}
              <div className="relative mb-4 flex items-center justify-center">
                <motion.div 
                  animate={{ rotate: [0, 5, -5, 0], scale: [1, 1.05, 1] }}
                  transition={{ repeat: Infinity, duration: 3 }}
                  className="w-16 h-16 bg-gradient-to-br from-emerald-400 to-green-600 rounded-full flex items-center justify-center relative z-10 shadow-[0_0_20px_rgba(16,185,129,0.4)]"
                >
                  <div className="flex gap-2">
                    <div className="w-2.5 h-2.5 bg-white rounded-full flex items-center justify-center">
                      <div className="w-1.5 h-1.5 bg-black rounded-full" />
                    </div>
                    <div className="w-2.5 h-2.5 bg-white rounded-full flex items-center justify-center">
                      <div className="w-1.5 h-1.5 bg-black rounded-full" />
                    </div>
                  </div>
                  <motion.div 
                    animate={{ scaleY: [1, 2, 1], opacity: [1, 0.8, 1] }}
                    transition={{ repeat: Infinity, duration: 0.8 }}
                    className="absolute -bottom-3 w-0.5 h-6 bg-rose-500 rounded-full origin-top"
                  />
                </motion.div>
                <div className="absolute -right-4 top-0 w-12 h-12 bg-emerald-500/20 rounded-full blur-lg" />
                <div className="absolute -left-6 bottom-1 w-14 h-14 bg-green-500/10 rounded-full blur-xl" />
              </div>

              <h2 className="text-2xl font-display font-black mb-3 text-emerald-400 tracking-tight">丛林冒险：反向贪吃蛇</h2>
              
              <div className="text-xs text-emerald-100/80 space-y-2 mb-6 text-left w-full max-w-[320px] bg-emerald-950/50 p-4 rounded-2xl border border-emerald-900/50 backdrop-blur-sm">
                <p className="flex items-start gap-3">
                  <span className="bg-emerald-900/50 p-1.5 rounded-lg">🎯</span>
                  <span><span className="text-emerald-400 font-bold">目标：</span>缩短蛇身至 1 段并钻进<span className="text-amber-400 font-bold underline decoration-wavy">神秘山洞</span>。</span>
                </p>
                <p className="flex items-start gap-3">
                  <span className="bg-emerald-900/50 p-1.5 rounded-lg">🍰</span>
                  <span><span className="text-blue-400 font-bold">蛋糕：</span>森林馈赠，吃掉可减少 1 段蛇身。</span>
                </p>
                <p className="flex items-start gap-3">
                  <span className="bg-emerald-900/50 p-1.5 rounded-lg">💣</span>
                  <span><span className="text-rose-400 font-bold">炸弹：</span>陷阱，碰到会强制增加 1 段蛇身。</span>
                </p>
                <p className="flex items-start gap-3">
                  <span className="bg-emerald-900/50 p-1.5 rounded-lg">⚡</span>
                  <span><span className="text-amber-400 font-bold">技能：</span>空格键开启 5 秒“暂停缩身”，仅限一次。</span>
                </p>
                <p className="flex items-start gap-3 text-[10px] opacity-60 italic">
                  <span>⚠️ 提示：每缩短 2 段，森林迷雾（边界）会向内收缩！</span>
                </p>
              </div>

              <button
                onClick={initGame}
                className="group relative bg-emerald-600 text-white px-10 py-3.5 rounded-xl font-black text-lg flex items-center gap-3 hover:bg-emerald-500 transition-all hover:scale-105 active:scale-95 shadow-[0_10px_30px_rgba(16,185,129,0.3)] overflow-hidden"
              >
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000" />
                <Play className="w-6 h-6 fill-current" /> 开启丛林冒险
              </button>
            </motion.div>
          )}

          {status === 'won' && (
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="absolute inset-0 bg-[#0a140a]/90 backdrop-blur-xl flex flex-col items-center justify-center p-8 text-white text-center"
            >
              <div className="bg-emerald-500/20 p-8 rounded-full mb-6 shadow-[0_0_50px_rgba(16,185,129,0.3)]">
                <Trophy className="w-20 h-20 text-amber-400" />
              </div>
              <h2 className="text-5xl font-display font-black mb-4 text-emerald-400">大获全胜！</h2>
              <div className="text-2xl mb-8 font-display">
                丛林评级: <span className="text-5xl font-black text-amber-400">{getRating(score)}</span>
                <div className="text-sm opacity-60 mt-2 tracking-widest uppercase">Final Score: {score}</div>
              </div>
              <button
                onClick={initGame}
                className="bg-emerald-600 text-white px-12 py-4 rounded-2xl font-black text-lg flex items-center gap-3 hover:bg-emerald-500 transition-all shadow-xl"
              >
                <RotateCcw className="w-6 h-6" /> 再次挑战
              </button>
            </motion.div>
          )}

          {status === 'lost' && (
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="absolute inset-0 bg-[#1a0a0a]/90 backdrop-blur-xl flex flex-col items-center justify-center p-8 text-white text-center"
            >
              <div className="bg-rose-500/20 p-8 rounded-full mb-6 shadow-[0_0_50px_rgba(244,63,94,0.3)]">
                <Skull className="w-20 h-20 text-rose-500" />
              </div>
              <h2 className="text-5xl font-display font-black mb-4 text-rose-500">迷失丛林</h2>
              <p className="mb-8 text-rose-200/70 font-medium max-w-[280px] leading-relaxed">{message}</p>
              <div className="text-2xl mb-10 font-display">得分: <span className="font-black">{score}</span></div>
              <button
                onClick={initGame}
                className="bg-rose-600 text-white px-12 py-4 rounded-2xl font-black text-lg flex items-center gap-3 hover:bg-rose-500 transition-all shadow-xl"
              >
                <RotateCcw className="w-6 h-6" /> 重新出发
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Footer Info */}
      <div className="mt-8 text-emerald-500/50 text-[10px] font-bold uppercase tracking-[0.3em] flex gap-8">
        <span className="flex items-center gap-2 hover:text-rose-400 transition-colors cursor-default"><Bomb className="w-4 h-4" /> Traps</span>
        <span className="flex items-center gap-2 hover:text-blue-400 transition-colors cursor-default"><Cake className="w-4 h-4" /> Items</span>
        <span className="flex items-center gap-2 hover:text-amber-400 transition-colors cursor-default"><Mountain className="w-4 h-4" /> Goal</span>
      </div>
    </div>
  );
}
