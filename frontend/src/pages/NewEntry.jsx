import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Save, Plus, X } from 'lucide-react'
import { format } from 'date-fns'
import api from '../lib/api'
import { useAuthStore } from '../store/authStore'
import './NewEntry.css'

function NewEntry() {
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const today = format(new Date(), 'yyyy-MM-dd')
  const preselectedDate = location.state?.date || today
  const userId = useAuthStore((s) => s.user?.id)

  const [formData, setFormData] = useState({
    date: preselectedDate,
    whatDidYouDo: '',
    thingsToRevise: [],
  })

  const [newRevisionItem, setNewRevisionItem] = useState('')

  // Create entry mutation
  const createEntryMutation = useMutation({
    mutationFn: async (data) => {
      const response = await api.post('/entries', {
        date: data.date,
        whatDidYouDo: data.whatDidYouDo,
        thingsToRevise: data.thingsToRevise,
      })
      return response.data
    },
    onSuccess: async (data) => {
      toast.success('Entry saved successfully!')
      queryClient.invalidateQueries({ queryKey: ['entries'] })
      queryClient.invalidateQueries({ queryKey: ['revisions'] })
      navigate('/')
    },
    onError: (error) => {
      const message = error.response?.data?.message || 'Failed to save entry'
      toast.error(message)
    },
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    createEntryMutation.mutate(formData)
  }

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value })
  }

  const addRevisionItem = () => {
    if (newRevisionItem.trim()) {
      setFormData({
        ...formData,
        thingsToRevise: [
          ...formData.thingsToRevise,
          newRevisionItem.trim()
        ],
      })
      setNewRevisionItem('')
    }
  }

  const removeRevisionItem = (index) => {
    setFormData({
      ...formData,
      thingsToRevise: formData.thingsToRevise.filter((_, i) => i !== index),
    })
  }

  const isFormValid = formData.whatDidYouDo.trim()

  return (
    <div className="new-entry fade-in">
      <div className="page-header">
        <h1 className="page-title">New Daily Entry</h1>
        <p className="page-subtitle">{format(new Date(formData.date), 'EEEE, MMMM d, yyyy')}</p>
      </div>

      <form onSubmit={handleSubmit} className="entry-form">
        <div className="form-section glass-card">
          <h2 className="section-title">Daily Entry</h2>

          <div className="form-group">
            <label className="label" htmlFor="whatDidYouDo">
              What did you do today? <span className="required">*</span>
            </label>
            <textarea
              id="whatDidYouDo"
              name="whatDidYouDo"
              className="textarea"
              value={formData.whatDidYouDo}
              onChange={handleChange}
              placeholder="Describe what you accomplished, learned, or worked on today..."
              maxLength={1000}
              required
              style={{ minHeight: '150px' }}
            />
            <p className="char-count">{formData.whatDidYouDo.length}/1000</p>
          </div>

          <div className="form-group">
            <label className="label">
              Things to revise
            </label>
            <p className="field-description">Add items you want to revise later. You'll receive email reminders after 1 day, 3 days, and 7 days.</p>
            
            <div className="revision-input-container">
              <input
                type="text"
                className="input"
                value={newRevisionItem}
                onChange={(e) => setNewRevisionItem(e.target.value)}
                placeholder="Enter something you want to revise..."
                maxLength={1000}
                onKeyPress={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addRevisionItem()
                  }
                }}
              />
              
              <button
                type="button"
                className="btn btn-secondary"
                onClick={addRevisionItem}
                disabled={!newRevisionItem.trim()}
              >
                <Plus size={20} />
                Add
              </button>
            </div>

            {formData.thingsToRevise.length > 0 && (
              <div className="revision-items">
                {formData.thingsToRevise.map((item, index) => (
                  <div key={index} className="revision-item-tag">
                    <span className="revision-text">{typeof item === 'string' ? item : item.text}</span>
                    <button
                      type="button"
                      className="remove-btn"
                      onClick={() => removeRevisionItem(index)}
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="form-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate('/')}
            disabled={createEntryMutation.isPending}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!isFormValid || createEntryMutation.isPending}
          >
            {createEntryMutation.isPending ? (
              <span className="loading-spinner" />
            ) : (
              <>
                <Save size={20} />
                Save Entry
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  )
}

export default NewEntry
