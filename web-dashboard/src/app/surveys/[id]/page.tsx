'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Download, Trash2, LayoutList, MessageSquareText } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import styles from './page.module.css';

export default function SurveyResponsesPage() {
  const { id } = useParams();
  const router = useRouter();
  const [survey, setSurvey] = useState<any>(null);
  const [responses, setResponses] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'questions' | 'responses'>('questions');
  const [lang, setLang] = useState<'en' | 'fi'>('en');

  useEffect(() => {
    async function loadData() {
      // 1. Fetch Survey Metadata
      const { data: surveyData } = await supabase
        .from('surveys')
        .select('*')
        .eq('id', id)
        .single();
        
      setSurvey(surveyData);

      // 2. Fetch Questions
      const { data: qData } = await supabase
        .from('questions')
        .select('*')
        .eq('survey_id', id)
        .order('order_index', { ascending: true });
        
      if (qData) setQuestions(qData);

      // 3. Fetch Responses JOIN
      const { data: responseData, error } = await supabase
        .from('responses')
        .select(`
          id,
          created_at,
          answer_value,
          participants(access_code),
          questions(text, question_type)
        `)
        .eq('survey_id', id)
        .order('created_at', { ascending: false });

      if (error) console.error(error);
      else setResponses(responseData || []);
      
      setLoading(false);
    }
    
    if (id) loadData();
  }, [id]);

  const handleDelete = async () => {
    if (responses.length > 0) {
      alert('This survey has answers, so it cannot be deleted. Deactivate it instead (edit it, or set it inactive) so participants no longer see it.');
      return;
    }
    if (!window.confirm('Delete this survey and its questions? This cannot be undone.')) return;

    // The database refuses to delete a survey that has answers; a refused
    // delete returns no rows rather than an error.
    const { data, error } = await supabase.from('surveys').delete().eq('id', id).select('id');
    if (error) {
      alert('Failed to delete the survey: ' + error.message);
    } else if (!data || data.length === 0) {
      alert('The survey was not deleted: it has answers, or you are not on this study\'s team.');
    } else {
      router.push('/surveys');
    }
  };

  const handleRouteToEdit = () => {
    if (responses.length > 0) {
      const proceed = window.confirm('WARNING: This survey has already been answered by participants!\n\nTo ensure we do not corrupt historical data, completing this edit will safely duplicate this survey as a new version and automatically Archive this original one. Do you wish to proceed?');
      if (!proceed) return;
    }
    router.push(`/surveys/${id}/edit`);
  };

  return (
    <div className="fade-in">
      <header className={styles.header} style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link href="/surveys" className="btn" style={{ background: 'var(--surface-border)', opacity: 0.8 }}>
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className={styles.title}>{lang === 'en' ? (survey?.title || 'Loading Survey...') : (survey?.translations?.fi?.title || survey?.title || 'Loading Survey...')}</h1>
            <span style={{ opacity: 0.6 }}>Id: {id}</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button className="btn" style={{ background: 'var(--surface)' }} onClick={handleRouteToEdit}>
            Edit Survey
          </button>
          <button className="btn" style={{ background: '#fee2e2', color: '#b91c1c' }} onClick={handleDelete}>
            <Trash2 size={18} />
            Delete Survey
          </button>
          {activeTab === 'responses' && (
            <button className="btn btn-primary" onClick={() => router.push('/export')}>
              <Download size={18} />
              Export CSV
            </button>
          )}
        </div>
      </header>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '1rem', marginBottom: '2rem', borderBottom: '1px solid var(--surface-border)', paddingBottom: '1rem' }}>
        <button 
          className="btn" 
          style={{ 
            background: activeTab === 'questions' ? 'var(--primary)' : 'transparent',
            color: activeTab === 'questions' ? '#fff' : 'var(--foreground)',
            opacity: activeTab === 'questions' ? 1 : 0.6
          }}
          onClick={() => setActiveTab('questions')}
        >
          <LayoutList size={18} />
          Questions Overview
        </button>
        <button 
          className="btn" 
          style={{ 
            background: activeTab === 'responses' ? 'var(--primary)' : 'transparent',
            color: activeTab === 'responses' ? '#fff' : 'var(--foreground)',
            opacity: activeTab === 'responses' ? 1 : 0.6
          }}
          onClick={() => setActiveTab('responses')}
        >
          <MessageSquareText size={18} />
          Participant Responses ({responses.length})
        </button>
      </div>

      <div className={`${styles.tableContainer} glass`}>
        {activeTab === 'questions' && (
          <>
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', padding: '1rem 1rem 0 1rem' }}>
              <button 
                className="btn" 
                style={{ background: lang === 'en' ? 'var(--primary)' : 'var(--surface-border)', color: lang === 'en' ? '#fff' : 'inherit', padding: '0.25rem 0.5rem', fontSize: '0.85rem' }}
                onClick={() => setLang('en')}
              >
                🇬🇧 English
              </button>
              <button 
                className="btn" 
                style={{ background: lang === 'fi' ? 'var(--primary)' : 'var(--surface-border)', color: lang === 'fi' ? '#fff' : 'inherit', padding: '0.25rem 0.5rem', fontSize: '0.85rem' }}
                onClick={() => setLang('fi')}
              >
                🇫🇮 Finnish
              </button>
            </div>
            <table className={styles.table}>
            <thead>
              <tr>
                <th style={{ width: '80px' }}>Order</th>
                <th>Type</th>
                <th>Question Prompt</th>
                <th>Parameters</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={4} style={{ textAlign: 'center' }}>Loading structure...</td></tr>
              ) : questions.length === 0 ? (
                <tr><td colSpan={4} style={{ textAlign: 'center', opacity: 0.5 }}>This survey has no questions defined.</td></tr>
              ) : (
                questions.map((q, index) => (
                  <tr key={q.id}>
                    <td style={{ fontWeight: 'bold', color: 'var(--primary)' }}># {index + 1}</td>
                    <td>
                      <span className="btn" style={{ background: 'var(--surface-border)', padding: '0.2rem 0.6rem', fontSize: '0.75rem', pointerEvents: 'none' }}>
                        {q.question_type.replace('_', ' ')}
                      </span>
                    </td>
                    <td style={{ fontWeight: 500 }}>
                      {lang === 'en' ? q.text : (q.translations?.fi?.text || <span style={{ opacity: 0.5 }}>{q.text} (missing translation)</span>)}
                    </td>
                    <td style={{ opacity: 0.6, fontSize: '0.85rem' }}>
                      {lang === 'en' ? (q.options ? JSON.stringify(q.options) : 'N/A') : (q.translations?.fi?.options ? JSON.stringify(q.translations.fi.options) : (q.options ? JSON.stringify(q.options) : 'N/A'))}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          </>
        )}

        {activeTab === 'responses' && (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Participant</th>
                <th>Question</th>
                <th>Answer Logged</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={4} style={{ textAlign: 'center' }}>Crunching data...</td></tr>
              ) : responses.length === 0 ? (
                <tr><td colSpan={4} style={{ textAlign: 'center' }}>No responses logged yet!</td></tr>
              ) : (
                responses.map((r) => (
                  <tr key={r.id}>
                    <td style={{ opacity: 0.6, fontSize: '0.9rem' }}>{new Date(r.created_at).toLocaleString()}</td>
                    <td style={{ fontWeight: '600' }}>{r.participants?.access_code || 'Unknown'}</td>
                    <td style={{ maxWidth: '300px' }}>{r.questions?.text || 'Removed Question'}</td>
                    <td>
                      <span style={{ 
                        background: 'var(--surface-border)', 
                        padding: '0.25rem 0.5rem', 
                        borderRadius: '0.25rem',
                        fontFamily: 'var(--font-geist-mono), monospace'
                      }}>
                        {String(r.answer_value?.value ?? JSON.stringify(r.answer_value))}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
