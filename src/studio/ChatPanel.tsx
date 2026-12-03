import { useCallback, useEffect, useState } from 'react'
import { AdminGate } from './MajorsPanel'
import { majorClient } from './majorClient'

/**
 * Chat moderation (owner request, 3 December 2026): the messages runners reported in the firepits
 * and the Majors' rooms, the runners banned from every chat, and the word filter. Database
 * functions chat_admin_* (administrators in major_admins only; the database checks it).
 */
export function ChatPanel() {
  return (
    <AdminGate title="Chat">
      <ChatAdmin />
    </AdminGate>
  )
}

interface Report {
  id: number
  /** Whose firepit, or which Major. */
  where: string
  room: string
  name: string
  body: string
  at: string
  reports: number
  /** Who hid it, if hidden: reports (three runners), owner, author or admin. */
  hidden: string | null
  banned: boolean
}

interface Ban {
  name: string
  at: string
}

async function call<T>(name: string, args?: Record<string, unknown>): Promise<{ data: T | null; error: string }> {
  const { data, error } = await majorClient().rpc(name, args)
  return error ? { data: null, error: error.message } : { data: data as T, error: '' }
}

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function ChatAdmin() {
  const [reports, setReports] = useState<Report[] | null>(null)
  const [bans, setBans] = useState<Ban[]>([])
  const [words, setWords] = useState('')
  const [savedWords, setSavedWords] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [r, b, w] = await Promise.all([call<Report[]>('chat_admin_reports'), call<Ban[]>('chat_admin_bans'), call<string[]>('chat_admin_words')])
    const problem = r.error || b.error || w.error
    if (problem) setMessage(`Could not read the chat: ${problem}`)
    setReports(r.data ?? [])
    setBans(b.data ?? [])
    const list = (w.data ?? []).join('\n')
    setWords(list)
    setSavedWords(list)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function run(name: string, args: Record<string, unknown>, done: string) {
    setBusy(true)
    setMessage('')
    const { error } = await call(name, args)
    setBusy(false)
    setMessage(error ? `Not done: ${error}` : done)
    await load()
  }

  const wordList = words
    .split(/[\n,]/)
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean)

  return (
    <div className="majors">
      <h1>Chat</h1>
      <p className="hint">
        The firepits (any visitor writes; each refuge's owner hides messages, silences runners and puts the fire out) and each Major's room
        (open from registration until 24 hours after the finish). Messages: 200 characters, one every 3 seconds, no links. A message three
        runners report is hidden until you review it here.
      </p>
      {message && <p role="status">{message}</p>}

      <h2>Reported messages</h2>
      {reports === null ? (
        <p className="loading">Reading the reports…</p>
      ) : reports.length === 0 ? (
        <p>Nothing to review.</p>
      ) : (
        <table className="grid">
          <thead>
            <tr>
              <th>Where</th>
              <th>Runner</th>
              <th>Message</th>
              <th>Reports</th>
              <th>Shown</th>
              <th>Review</th>
            </tr>
          </thead>
          <tbody>
            {reports.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.room.startsWith('camp:') ? `${r.where}'s firepit` : `Major: ${r.where}`}
                  <br />
                  <small>{when(r.at)}</small>
                </td>
                <td>
                  {r.name}
                  {r.banned && <small> (banned)</small>}
                </td>
                <td>{r.body}</td>
                <td>{r.reports}</td>
                <td>{r.hidden ? `Hidden (${r.hidden})` : 'Shown'}</td>
                <td>
                  <button type="button" className="ghost small" disabled={busy} onClick={() => void run('chat_admin_resolve', { p_id: r.id, p_action: 'keep' }, 'Kept: shown again.')}>
                    Keep
                  </button>{' '}
                  <button type="button" className="ghost small" disabled={busy} onClick={() => void run('chat_admin_resolve', { p_id: r.id, p_action: 'hide' }, 'Message hidden.')}>
                    Hide
                  </button>{' '}
                  <button
                    type="button"
                    className="small"
                    disabled={busy}
                    onClick={() =>
                      window.confirm(`Hide this message and ban ${r.name} from every chat?`) &&
                      void run('chat_admin_resolve', { p_id: r.id, p_action: 'ban' }, `Hidden; ${r.name} is banned from the chats.`)
                    }
                  >
                    Hide and ban
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Banned runners</h2>
      {bans.length === 0 ? (
        <p>Nobody is banned.</p>
      ) : (
        <ul>
          {bans.map((b) => (
            <li key={b.name + b.at}>
              {b.name} <small>since {when(b.at)}</small>{' '}
              <button type="button" className="ghost small" disabled={busy} onClick={() => void run('chat_admin_unban', { p_name: b.name }, `${b.name} can write again.`)}>
                Lift the ban
              </button>
            </li>
          ))}
        </ul>
      )}

      <h2>Word filter</h2>
      <p className="hint">
        One word or phrase per line (letters, digits, spaces, apostrophes and hyphens). In a message, each whole word on the list becomes asterisks,
        in any case. Saved straight to the game (no proposal needed).
      </p>
      <textarea aria-label="Filtered words" rows={12} value={words} onChange={(e) => setWords(e.target.value)} style={{ width: '100%', maxWidth: 480 }} />
      <p>
        <button
          type="button"
          disabled={busy || words === savedWords}
          onClick={() => void run('chat_admin_set_words', { p_words: wordList }, `Word filter saved (${new Set(wordList).size} words).`)}
        >
          Save the words
        </button>
      </p>
    </div>
  )
}
