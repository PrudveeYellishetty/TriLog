import { useState, useEffect } from 'react'
import { Pin, Plus, X, ExternalLink, Trash2 } from 'lucide-react'
import './PinBoard.css'

function PinBoard() {
  const [links, setLinks] = useState([])
  const [isAdding, setIsAdding] = useState(false)
  const [newLink, setNewLink] = useState({ title: '', url: '' })

  useEffect(() => {
    const savedLinks = localStorage.getItem('dashboard_pinned_links')
    if (savedLinks) {
      try {
        setLinks(JSON.parse(savedLinks))
      } catch (e) {
        console.error('Failed to parse pinned links', e)
      }
    }
  }, [])

  const saveLinks = (updatedLinks) => {
    setLinks(updatedLinks)
    localStorage.setItem('dashboard_pinned_links', JSON.stringify(updatedLinks))
  }

  const handleAddLink = (e) => {
    e.preventDefault()
    if (!newLink.title || !newLink.url) return

    let url = newLink.url
    if (!/^https?:\/\//i.test(url)) {
      url = 'https://' + url
    }

    const updatedLinks = [...links, { ...newLink, url, id: Date.now() }]
    saveLinks(updatedLinks)
    setNewLink({ title: '', url: '' })
    setIsAdding(false)
  }

  const handleDeleteLink = (id) => {
    const updatedLinks = links.filter(link => link.id !== id)
    saveLinks(updatedLinks)
  }

  return (
    <div className="card dashboard-card glass-card pin-board">
      <div className="card-header">
        <h3 className="card-title">
          <Pin size={20} className="pin-icon" />
          Pin Board
        </h3>
        <button 
          className="btn-icon-sm"
          onClick={() => setIsAdding(!isAdding)}
          title="Add Link"
        >
          {isAdding ? <X size={18} /> : <Plus size={18} />}
        </button>
      </div>

      <div className="pin-board-content">
        {isAdding && (
          <form onSubmit={handleAddLink} className="add-link-form">
            <input
              type="text"
              placeholder="Title (e.g. DSA Sheet)"
              className="pin-input"
              value={newLink.title}
              onChange={(e) => setNewLink({ ...newLink, title: e.target.value })}
              autoFocus
            />
            <input
              type="text"
              placeholder="URL (e.g. leetcode.com)"
              className="pin-input"
              value={newLink.url}
              onChange={(e) => setNewLink({ ...newLink, url: e.target.value })}
            />
            <button type="submit" className="btn btn-primary btn-xs btn-full">
              Add Pin
            </button>
          </form>
        )}

        <div className="pinned-links-list">
          {links.length === 0 && !isAdding ? (
            <div className="empty-pins">
              <p>Pin important links here for quick access.</p>
            </div>
          ) : (
            links.map(link => (
              <div key={link.id} className="pinned-link-item">
                <a href={link.url} target="_blank" rel="noopener noreferrer" className="link-content">
                  <ExternalLink size={14} />
                  <span>{link.title}</span>
                </a>
                <button 
                  className="delete-pin-btn"
                  onClick={() => handleDeleteLink(link.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

export default PinBoard
