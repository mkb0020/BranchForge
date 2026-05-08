// SimulatorModal.jsx — BranchForge STORY SIMULATOR
import { useState, useEffect, useCallback, useRef } from "react"
import { readFile } from "@tauri-apps/plugin-fs"

const CHOICE_COLORS = { A: "#00ffffd5", B: "#67febdce" } //  CHOICE PALETTE (MIRRORS BranchForge) 

async function filePathToObjectUrl(filePath) { //  IMAGE HELPERS (SELF-CONTAINED COPY FROM BranchForge )
  try {
    const bytes = await readFile(filePath)
    const ext = filePath.split(".").pop()?.toLowerCase() || "png"
    const mime =
      ext === "jpg" || ext === "jpeg" ? "image/jpeg"
      : ext === "webp" ? "image/webp"
      : "image/png"
    return URL.createObjectURL(new Blob([bytes], { type: mime }))
  } catch { return null }
}

function useObjectUrl(filePath) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (!filePath) { setUrl(null); return }
    let stale = false
    filePathToObjectUrl(filePath).then((u) => { if (!stale) setUrl(u) })
    return () => {
      stale = true
      setUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null })
    }
  }, [filePath])
  return url
}

function Starfield() { //  STARFIELD (SHOWN WHEN NO SCENE IMAGE) 
  const stars = Array.from({ length: 120 }, (_, i) => ({
    cx: `${(i * 137.5) % 100}%`,
    cy: `${(i * 91.3) % 100}%`,
    r: i % 5 === 0 ? 1.4 : i % 3 === 0 ? 0.9 : 0.5,
    fill: i % 7 === 0 ? "#A55AFF" : i % 11 === 0 ? "#67FEBD" : "#fff",
    opacity: 0.08 + (i % 5) * 0.07,
  }))
  return (
    <svg width="100%" height="100%" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {stars.map((s, i) => <circle key={i} {...s} />)}
    </svg>
  )
}

function Breadcrumb({ history, currentNodeId, nodes, rootId, onJump }) { //  BREADCRUMB TRAIL
  if (history.length === 0) return null
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap",
      padding: "0 4px",
    }}>
      {history.map((step, i) => {
        const col = step.choice ? CHOICE_COLORS[step.choice] : "#9090C0"
        const label = step.nodeId === rootId ? "◆" : (step.choice || "?")
        return (
          <span key={i} style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <button onClick={() => onJump(i)}
              style={{
                padding: "2px 7px", background: "rgba(165,90,255,0.15)",
                border: `1px solid ${col}`, borderRadius: 4,
                color: col, fontSize: 10, fontFamily: "SpaceLetters, monospace",
                cursor: "pointer", letterSpacing: 1,
              }}>
              {label}
            </button>
            <span style={{ color: "#2a1040", fontSize: 9 }}>›</span>
          </span>
        )
      })}
      <span style={{
        padding: "2px 7px", background: "rgba(165,90,255,0.15)",
        border: "1px solid #A55AFF60", borderRadius: 4,
        color: "#c4b5fd", fontSize: 10, fontFamily: "SpaceLetters, monospace", letterSpacing: 1,
      }}>✰</span>
    </div>
  )
}

function ChoiceBtn({ ch, text, onClick }) { //  CHOICE BUTTON
  const col = CHOICE_COLORS[ch]
  const [hovered, setHovered] = useState(false)
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display: "flex", alignItems: "flex-start", gap: 14,
        padding: "12px 18px",
        background: hovered ? "rgba(164, 90, 255, 0.13)" : "rgba(165,90,255,0.08)",
        border: `1px solid ${hovered ? col: col}`,
        borderRadius: 10, cursor: "pointer", textAlign: "left",
        transition: "background 0.15s, border-color 0.15s, transform 0.1s",
        transform: hovered ? "translateX(1px)" : "none",
        fontFamily: "monospace",
        width: "100%",
      }}>
      <span style={{
        color: col, fontWeight: "bold", fontSize: 12,
        minWidth: 22, letterSpacing: 1, paddingTop: 1,
        flexShrink: 0,
        textShadow: hovered ? `0 0 12px ${col}` : "none",
        transition: "text-shadow 0.15s",
      }}>{ch}</span>
      <span style={{
        color: hovered ? "#e8d8ff" : "#c4b5fd",
        fontSize: 13, lineHeight: 1.65, transition: "color 0.15s",
      }}>
        {text}
      </span>
    </button>
  )
}

function SceneBackground({ path, visible }) { //  SCENE IMAGE LAYER 
  const url = useObjectUrl(path)
  return (
    <div style={{
      position: "absolute", inset: 0,
      transition: "opacity 0.5s ease",
      opacity: visible ? 1 : 0,
    }}>
      {url ? (
        <img src={url} alt="scene"
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      ) : (
        <div style={{
          width: "100%", height: "100%",
          background: "radial-gradient(ellipse at 38% 28%, #1c0042 0%, #080014 55%, #000 100%)",
        }}>
          <Starfield />
        </div>
      )}
      {/* SUBTLE VIGNETTE ONLY */}
      <div style={{
        position: "absolute", inset: 0,
        background: "radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.35) 100%)",
      }} />
    </div>
  )
}

export default function SimulatorModal({ //  MAIN COMPONENT 
  startNodeId,
  nodes,
  rootId,
  premise,
  onClose,
}) {
  const initId = startNodeId || rootId
  const [history, setHistory] = useState([]) // HISTORY: ARRAY OF { nodeId, choice } — nodeId = WHERE WE WERE, choice = WHAT WE PICKED
  const [currentId, setCurrentId] = useState(initId)
  const [imgVisible,  setImgVisible]  = useState(true)  // IMAGE FADE
  const [textVisible, setTextVisible] = useState(true)  // TEXT FADE — DELAYED AFTER IMAGE
  const panelRef = useRef(null)
  const node = nodes[currentId]
  const liveChoices = node // CHOICES THAT LEAD SOMEWHERE
    ? Object.keys(CHOICE_COLORS).filter(
        (ch) => node.choices[ch]?.trim() && node.childIds[ch] && nodes[node.childIds[ch]]
      )
    : []

  const deadChoices = node // CHOICES THAT HAVE TEXT BUT NO CHILD YET - DEAD END
    ? Object.keys(CHOICE_COLORS).filter(
        (ch) => node.choices[ch]?.trim() && !node.childIds[ch]
      )
    : []

  const isLeaf = liveChoices.length === 0
  const isFinalScene = node?.isFinal === true

  // ── TRANSITIONS ────────────────────────────────────────────────────────────
  const transition = useCallback((fn) => {
    setImgVisible(false)
    setTextVisible(false)
    setTimeout(() => {
      fn()
      panelRef.current?.scrollTo({ top: 0, behavior: "instant" })
      setImgVisible(true)                          // IMAGE FADES IN FIRST
      setTimeout(() => setTextVisible(true), 480)  // TEXT FADES IN AFTER A BEAT
    }, 280)
  }, [])

  const navigate = useCallback((choice) => {
    if (!node) return
    const childId = node.childIds[choice]
    if (!childId || !nodes[childId]) return
    transition(() => {
      setHistory((h) => [...h, { nodeId: currentId, choice }])
      setCurrentId(childId)
    })
  }, [node, currentId, nodes, transition])

  const goBack = useCallback(() => {
    if (history.length === 0) return
    transition(() => {
      const prev = history[history.length - 1]
      setHistory((h) => h.slice(0, -1))
      setCurrentId(prev.nodeId)
    })
  }, [history, transition])

  const jumpToHistory = useCallback((idx) => { // JUMP TO AN EARLIER POINT IN HISTORY - BREADCRUMBS CLICK
    transition(() => {
      setCurrentId(history[idx].nodeId)
      setHistory((h) => h.slice(0, idx))
    })
  }, [history, transition])

  const restart = useCallback(() => {
    transition(() => {
      setHistory([])
      setCurrentId(initId)
    })
  }, [initId, transition])

  // KEYBOARD SHORTCUTS
  useEffect(() => {
    const handler = (e) => {
      if (e.key === "Escape") onClose()
      if (e.key === "Backspace" || e.key === "ArrowLeft") goBack()
      if (["a", "b"].includes(e.key.toLowerCase())) {
        const ch = e.key.toUpperCase()
        if (liveChoices.includes(ch)) navigate(ch)
      }
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [goBack, navigate, liveChoices, onClose])

  if (!node) return null

  const stepNum = history.length + 1
  const incomingChoice = history.length > 0 ? history[history.length - 1].choice : null
  const incomingText = incomingChoice && nodes[history[history.length - 1]?.nodeId]?.choices[incomingChoice]

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 700,
      background: "#000",
      display: "flex", flexDirection: "column",
      fontFamily: "SpaceLetters, monospace",
      overflow: "hidden",
    }}>

      {/*  SCENE BACKGROUND — FULL SCREEN  */}
      <SceneBackground path={node.image} visible={imgVisible} />

      {/*  TOP BAR  */}
      <div style={{
        position: "relative", zIndex: 10,
        padding: "12px 16px",
        display: "flex", alignItems: "center", gap: 8,
        background: "linear-gradient(to bottom, rgba(0,0,0,0.7) 0%, transparent 100%)",
      }}>
        {/* BACK */}
        <button onClick={goBack} disabled={history.length === 0}
          style={{
            padding: "6px 13px", borderRadius: 6, fontSize: 11, letterSpacing: 1,
            fontFamily: "SpaceLetters, monospace", cursor: history.length > 0 ? "pointer" : "default",
            background: "rgba(23,0,50,0.82)", transition: "all 0.15s",
            border: history.length > 0 ? "1px solid #A55AFF70" : "1px solid #1a0030",
            color: history.length > 0 ? "#A55AFF" : "#2a1040",
          }}>← Back</button>

        {/* RESTART */}
        <button onClick={restart}
          style={{
            padding: "6px 13px", borderRadius: 6, fontSize: 11, letterSpacing: 1,
            fontFamily: "SpaceLetters, monospace", cursor: "pointer",
            background: "rgba(23,0,50,0.82)", border: "1px solid #37025a", color: "#830cde",
          }}>⟳</button>

        {/* SCENE COUNTER */}
        <div style={{ flex: 1, textAlign: "center" }}>
          <span style={{ color: "#A55AFF60", fontSize: 10, letterSpacing: 2 }}>◎ SCENE {stepNum}
            {node.metadata?.tone
              ? <span style={{ color: "#830cde", marginLeft: 8 }}>· {node.metadata.tone}</span>
              : null
            }
          </span>
        </div>

        {/* KEYBOARD HINT  */}
        <span style={{ color: "#9090c08a", fontSize: 9, letterSpacing: 0.5 }}>
          esc to close
        </span>

        {/* CLOSE */}
        <button onClick={onClose}
          style={{
            width: 30, height: 30, background: "rgba(23,0,50,0.82)",
            border: "1px solid #cc0000be", borderRadius: 6, color: "#cc0000be",
            cursor: "pointer", fontSize: 14, display: "flex", alignItems: "center",
            justifyContent: "center", fontFamily: "SpaceLetters, monospace",
          }}>✕</button>
      </div>

      {/*  OVERLAY PANEL — ABSOLUTELY POSITIONED AT BOTTOM, MAX 50VH  */}
      <div style={{
        position: "absolute", bottom: 0, left: 0, right: 0,
        zIndex: 10, padding: "0 28px 28px",
        transition: "opacity 0.38s ease",
        opacity: textVisible ? 1 : 0,
        pointerEvents: textVisible ? "auto" : "none",
      }}>
        {/* BLURRED SEMI-TRANSPARENT WRAPPER */}
        <div
          ref={panelRef}
          style={{
            maxHeight: "45vh",
            overflowY: "auto",
            background: "rgba(4, 0, 14, 0.48)",
            backdropFilter: "blur(22px)",
            WebkitBackdropFilter: "blur(22px)",
            border: "1px solid rgba(165,90,255,0.18)",
            borderRadius: 16,
            display: "flex", flexDirection: "column", gap: 0,
          }}>

          {/* ── SCENE CONTAINER ─────────────────────────────── */}
          <div style={{ padding: "20px 24px 14px", display: "flex", flexDirection: "column", gap: 12 }}>

            {/* BREADCRUMBS */}
            {history.length > 0 && (
              <Breadcrumb
                history={history}
                currentNodeId={currentId}
                nodes={nodes}
                rootId={rootId}
                onJump={jumpToHistory}
              />
            )}

            {/* PREMISE AT ROOT */}
            {currentId === rootId && premise && (
              <div style={{
                background: "rgba(103,254,189,0.05)",
                border: "1px solid #59e84c46",
                borderRadius: 8, padding: "10px 14px",
              }}>
                <div style={{ color: "#59e84c96", fontSize: 11, letterSpacing: 2.5, marginBottom: 5 }}>
                  PREMISE
                </div>
                <div style={{ color: "#59e84cce", fontSize: 13, lineHeight: 1.7, fontFamily: "monospace" }}>
                  {premise}
                </div>
              </div>
            )}

            {/* INCOMING CHOICE LABEL */}
            {incomingText && (
              <div style={{
                borderLeft: `2px solid ${CHOICE_COLORS[incomingChoice]}`,
                paddingLeft: 12,
                color: `${CHOICE_COLORS[incomingChoice]}`,
                fontSize: 11, fontStyle: "italic", lineHeight: 1.5, fontFamily: "monospace",
              }}>
                {incomingText}
              </div>
            )}

            {/* SCENE TEXT */}
            <div style={{
              color: "#eddeff", fontSize: 14, lineHeight: 1.85,
              letterSpacing: 0.2, fontFamily: "monospace",
            }}>
              {node.prompt?.trim()
                ? node.prompt
                : <span style={{ color: "#2a1040", fontStyle: "italic" }}>(no scene text)</span>
              }
            </div>
          </div>

          {/* DIVIDER */}
          {(liveChoices.length > 0 || (isLeaf && deadChoices.length > 0) || isLeaf || isFinalScene) && (
            <div style={{ height: 1, background: "rgba(165,90,255,0.12)", margin: "0 24px" }} />
          )}

          {/* ── CHOICES CONTAINER ───────────────────────────── */}
          <div style={{ padding: "14px 24px 20px", display: "flex", flexDirection: "column", gap: 10 }}>

            {/*  LIVE CHOICES (only when not a final scene) */}
            {!isFinalScene && liveChoices.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, fontFamily: "monospace" }}>
                {liveChoices.map((ch) => (
                  <ChoiceBtn key={ch} ch={ch} text={node.choices[ch]} onClick={() => navigate(ch)} />
                ))}
              </div>
            )}

            {/*  DEAD-END CHOICES (only when not a final scene and truly a dead end)  */}
            {!isFinalScene && isLeaf && deadChoices.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ color: "#830cde", fontSize: 10, letterSpacing: 2 }}>UNEXPLORED BRANCHES</div>
                {deadChoices.map((ch) => (
                  <div key={ch} style={{
                    display: "flex", alignItems: "flex-start", gap: 14,
                    padding: "10px 18px", opacity: 0.35,
                    border: `1px solid ${CHOICE_COLORS[ch]}25`, borderRadius: 10,
                  }}>
                    <span style={{ color: CHOICE_COLORS[ch], fontSize: 12, minWidth: 22, letterSpacing: 1 }}>{ch}</span>
                    <span style={{ color: "#8060a0", fontSize: 13, lineHeight: 1.65 }}>{node.choices[ch]}</span>
                  </div>
                ))}
              </div>
            )}

            {/*  FINAL SCENE — INTENTIONAL ENDING  */}
            {isFinalScene && (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18, padding: "8px 0 4px" }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                  <div style={{
                    fontSize: 22, letterSpacing: 6, color: "#FFD700",
                    textShadow: "0 0 24px #FFD70080, 0 0 48px #FFD70030",
                    fontFamily: "SpaceLetters, monospace",
                  }}>★ ★ ★</div>
                  <div style={{
                    color: "#FFD700cc", fontSize: 11, letterSpacing: 6,
                    border: "1px solid #FFD70055", borderRadius: 20, padding: "7px 28px",
                    background: "rgba(255,215,0,0.05)",
                    fontFamily: "SpaceLetters, monospace",
                    textShadow: "0 0 12px #FFD70040",
                  }}>THE END</div>
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                  {history.length > 0 && (
                    <button onClick={goBack} style={{
                      padding: "8px 22px", background: "rgba(23,0,50,0.9)",
                      border: "1px solid #A55AFF60", borderRadius: 8,
                      color: "#A55AFF", fontSize: 11, fontFamily: "SpaceLetters, monospace",
                      cursor: "pointer", letterSpacing: 1,
                    }}>← Go Back</button>
                  )}
                  <button onClick={restart} style={{
                    padding: "8px 22px", background: "rgba(23,0,50,0.9)",
                    border: "1px solid #FFD70055", borderRadius: 8,
                    color: "#FFD700cc", fontSize: 11, fontFamily: "SpaceLetters, monospace",
                    cursor: "pointer", letterSpacing: 1,
                  }}>⟳ Play Again</button>
                </div>
              </div>
            )}

            {/*  END STATE (unfinished dead-end — not an intentional ending)  */}
            {!isFinalScene && isLeaf && (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
                <div style={{
                  color: "#FFC7FF", fontSize: 10, letterSpacing: 5,
                  border: "1px solid #ffc7ffa2", borderRadius: 20, padding: "6px 24px",
                  background: "rgba(103,254,189,0.04)",
                }}>★  END OF PATH  ★</div>
                <div style={{ display: "flex", gap: 10 }}>
                  {history.length > 0 && (
                    <button onClick={goBack} style={{
                      padding: "8px 22px", background: "rgba(23,0,50,0.9)",
                      border: "1px solid #A55AFF60", borderRadius: 8,
                      color: "#A55AFF", fontSize: 11, fontFamily: "SpaceLetters, monospace",
                      cursor: "pointer", letterSpacing: 1,
                    }}>← Go Back</button>
                  )}
                  <button onClick={restart} style={{
                    padding: "8px 22px", background: "rgba(23,0,50,0.9)",
                    border: "1px solid #830cde82", borderRadius: 8,
                    color: "#830cde", fontSize: 11, fontFamily: "SpaceLetters, monospace",
                    cursor: "pointer", letterSpacing: 1,
                  }}>⟳ Play Again</button>
                </div>
              </div>
            )}

          </div>
        </div>
      </div>

      <style>{`
        @font-face {
          font-family: 'SpaceLetters';
          src: url('/assets/fonts/SpaceLetters.ttf') format('truetype');
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        button { outline: none; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #37025a; border-radius: 3px; }
      `}</style>
    </div>
  )
}