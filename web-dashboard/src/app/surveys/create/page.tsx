'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2, Save, FileJson, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { supabase } from '@/utils/supabase';
import { useStudy } from '@/components/StudyContext/StudyContext';
import styles from './page.module.css';

type QuestionType = 'open_text' | 'slider' | 'multiple_choice' | 'instruction';

interface Question {
  id: string; // temp id for UI
  type: QuestionType;
  text: string;
  text_fi?: string;
  options: any;
  options_fi?: any;
}

export default function CreateSurvey() {
  const router = useRouter();
  const { activeStudy } = useStudy();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [titleFi, setTitleFi] = useState('');
  const [descriptionFi, setDescriptionFi] = useState('');
  const [triggerType, setTriggerType] = useState<'scheduled' | 'event'>('scheduled');
  const [eventLabel, setEventLabel] = useState('');
  const [eventLabelFi, setEventLabelFi] = useState('');
  const [lang, setLang] = useState<'en' | 'fi'>('en');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [saving, setSaving] = useState(false);
  
  const [showJsonMode, setShowJsonMode] = useState(false);
  const [jsonInput, setJsonInput] = useState('{\n  "title": "",\n  "description": "",\n  "questions": []\n}');

  const addQuestion = (type: QuestionType) => {
    setQuestions([
      ...questions,
      {
        id: Math.random().toString(),
        type,
        text: '',
        text_fi: '',
        options: type === 'slider' ? { min: 0, max: 100 } : (type === 'multiple_choice' ? { choices: [], allowMultiple: false } : null),
        options_fi: type === 'slider' ? { min: 0, max: 100 } : (type === 'multiple_choice' ? { choices: [], allowMultiple: false } : null)
      }
    ]);
  };

  const updateQuestion = (id: string, updates: Partial<Question>) => {
    setQuestions(questions.map(q => q.id === id ? { ...q, ...updates } : q));
  };

  const removeQuestion = (id: string) => {
    setQuestions(questions.filter(q => q.id !== id));
  };

  const handleJsonImport = () => {
    try {
      const parsed = JSON.parse(jsonInput);
      if (parsed.title) setTitle(parsed.title);
      if (parsed.description) setDescription(parsed.description);
      if (parsed.questions && Array.isArray(parsed.questions)) {
        setQuestions(parsed.questions.map((q: any) => ({
          ...q,
          id: Math.random().toString()
        })));
      }
      setShowJsonMode(false);
    } catch (e) {
      alert('Invalid JSON format. Please double check.');
    }
  };

  const handleSave = async () => {
    if (!title) return alert('Title is required');
    if (questions.length === 0) return alert('At least 1 question is required');
    
    // Multiple Choice structural validity check
    for (const q of questions) {
      if (q.type === 'multiple_choice') {
        let choices = [];
        if (q.options?.rawInput !== undefined) {
           choices = q.options.rawInput.split(',').map((s: string) => s.trim()).filter((s: string) => s.length > 0);
        } else {
           choices = q.options?.choices || (Array.isArray(q.options) ? q.options : []);
        }
        
        if (choices.length < 2) {
           return alert(`Failed constraints on Question "${q.text || 'Untitled'}": Multiple choice questions must have at least 2 alternatives defined.`);
        }
      }
    }
    
    setSaving(true);
    
    if (!activeStudy) {
      alert('Please select an active study first.');
      setSaving(false);
      return;
    }
    
    // 1. Insert Survey
    const { data: surveyData, error: surveyError } = await supabase
      .from('surveys')
      .insert([{
        title, 
        description, 
        translations: {
          fi: {
            title: titleFi || null,
            description: descriptionFi || null,
            event_label: triggerType === 'event' ? (eventLabelFi || titleFi || null) : null
          }
        },
        is_active: true, 
        trigger_type: triggerType, 
        event_label: triggerType === 'event' ? (eventLabel || title) : null,
        study_id: activeStudy.id 
      }])
      .select()
      .single();
      
    if (surveyError || !surveyData) {
      console.error(surveyError);
      alert('Failed to save survey.');
      setSaving(false);
      return;
    }

    // 2. Insert Questions
    const insertData = questions.map((q: any, index) => {
      let rawType = String(q.type || q.question_type || 'open_text').toLowerCase().trim().replace(/ /g, '_');
      
      if (rawType.includes('choice') || rawType.includes('radio') || rawType.includes('multiple')) rawType = 'multiple_choice';
      else if (rawType.includes('slide') || rawType.includes('scale')) rawType = 'slider';
      else rawType = 'open_text';

      let isInstruction = false;
      if (rawType === 'instruction') {
        rawType = 'open_text';
        isInstruction = true;
      }

      let parsedOptions: any = q.options ?? null;
      let parsedOptionsFi: any = q.options_fi ?? null;
      
      if (rawType === 'multiple_choice') {
         let choices = [];
         if (q.options?.rawInput !== undefined) {
            choices = q.options.rawInput.split(',').map((s: string) => s.trim()).filter((s: string) => s.length > 0);
         } else {
            choices = q.options?.choices || (Array.isArray(q.options) ? q.options : []);
         }
         parsedOptions = { choices, allowMultiple: q.options?.allowMultiple === true };

         let choicesFi = [];
         if (q.options_fi?.rawInput !== undefined) {
            choicesFi = q.options_fi.rawInput.split(',').map((s: string) => s.trim()).filter((s: string) => s.length > 0);
         } else {
            choicesFi = q.options_fi?.choices || (Array.isArray(q.options_fi) ? q.options_fi : []);
         }
         parsedOptionsFi = { choices: choicesFi, allowMultiple: q.options?.allowMultiple === true };
      } else if (isInstruction) {
         parsedOptions = { is_instruction: true };
         parsedOptionsFi = { is_instruction: true };
      }


      return {
        survey_id: surveyData.id,
        question_type: rawType,
        text: q.text || 'Missing question text',
        options: parsedOptions,
        translations: {
          fi: {
            text: q.text_fi || null,
            options: parsedOptionsFi
          }
        },
        order_index: index
      };
    });
    
    const { error: questionsError } = await supabase
      .from('questions')
      .insert(insertData);
      
    if (questionsError) {
      console.error(questionsError);
      alert('Failed to save questions: ' + JSON.stringify(questionsError, null, 2));
    } else {
      router.push('/surveys');
    }
    
    setSaving(false);
  };

  return (
    <div className={`fade-in ${styles.container}`}>
      <header className={styles.header}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link href="/surveys" className="btn" style={{ background: 'var(--surface-border)', opacity: 0.8 }}>
            <ArrowLeft size={18} />
          </Link>
          <h1 className={styles.title}>Builder</h1>
        </div>
        
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button 
            className="btn" 
            style={{ background: 'var(--surface-border)' }}
            onClick={() => setShowJsonMode(!showJsonMode)}
          >
            <FileJson size={18} />
            {showJsonMode ? 'Visual Builder' : 'JSON Import'}
          </button>
          
          <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? <div className="spin"><Plus size={18} /></div> : <Save size={18} />}
            Publish Survey
          </button>
        </div>
      </header>

      {showJsonMode ? (
        <div className={`${styles.section} glass`}>
          <h2 className={styles.sectionTitle}>Import JSON</h2>
          <textarea 
            className={`${styles.textarea} ${styles.jsonInput}`}
            value={jsonInput}
            onChange={(e) => setJsonInput(e.target.value)}
          />
          <button className="btn btn-primary" onClick={handleJsonImport} style={{ alignSelf: 'flex-start' }}>
            Apply Import
          </button>
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', justifyContent: 'center' }}>
            <button 
              className="btn" 
              style={{ background: lang === 'en' ? 'var(--primary)' : 'var(--surface-border)', color: lang === 'en' ? '#fff' : 'inherit' }}
              onClick={() => setLang('en')}
            >
              🇬🇧 English (Primary)
            </button>
            <button 
              className="btn" 
              style={{ background: lang === 'fi' ? 'var(--primary)' : 'var(--surface-border)', color: lang === 'fi' ? '#fff' : 'inherit' }}
              onClick={() => setLang('fi')}
            >
              🇫🇮 Finnish
            </button>
          </div>

          <div className={`${styles.section} glass`}>
            <h2 className={styles.sectionTitle}>Overview Details</h2>
            <div className={styles.formGroup}>
              <label className={styles.label}>Survey Title {lang === 'fi' && '(Finnish)'}</label>
              <input 
                className={styles.input} 
                placeholder={lang === 'fi' ? "Esim. Päivittäinen mielialakysely" : "e.g. Daily Mood Check-in"}
                value={lang === 'en' ? title : titleFi}
                onChange={e => lang === 'en' ? setTitle(e.target.value) : setTitleFi(e.target.value)}
              />
            </div>
            
            <div className={styles.formGroup}>
              <label className={styles.label}>Description {lang === 'fi' && '(Finnish)'}</label>
              <textarea 
                className={styles.textarea} 
                placeholder={lang === 'fi' ? "Ohjeet osallistujalle..." : "Instructions for the participant..."}
                value={lang === 'en' ? description : descriptionFi}
                onChange={e => lang === 'en' ? setDescription(e.target.value) : setDescriptionFi(e.target.value)}
              />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label}>Survey Type</label>
              <select 
                className={styles.input}
                value={triggerType}
                onChange={e => setTriggerType(e.target.value as 'scheduled' | 'event')}
                style={{ cursor: 'pointer' }}
              >
                <option value="scheduled">📅 Scheduled (sent via notifications)</option>
                <option value="event">⚡ Event-Triggered (participant taps a button)</option>
              </select>
            </div>

            {triggerType === 'event' && (
              <div className={styles.formGroup}>
                <label className={styles.label}>Button Label (shown to participant) {lang === 'fi' && '(Finnish)'}</label>
                <input 
                  className={styles.input}
                  placeholder={lang === 'fi' ? 'Esim. "Interventio suoritettu"' : 'e.g. "Intervention Completed"'}
                  value={lang === 'en' ? eventLabel : eventLabelFi}
                  onChange={e => lang === 'en' ? setEventLabel(e.target.value) : setEventLabelFi(e.target.value)}
                />
              </div>
            )}
          </div>

          <div className={`${styles.section} glass`}>
            <div className={styles.flexRow} style={{ alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--surface-border)', paddingBottom: '0.5rem' }}>
              <h2 className={styles.sectionTitle} style={{ border: 'none', margin: 0, padding: 0 }}>Questions</h2>
              
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button className="btn" style={{ background: 'var(--surface)' }} onClick={() => addQuestion('slider')}>
                  + Slider
                </button>
                <button className="btn" style={{ background: 'var(--surface)' }} onClick={() => addQuestion('open_text')}>
                  + Open Text
                </button>
                <button className="btn" style={{ background: 'var(--surface)' }} onClick={() => addQuestion('multiple_choice')}>
                  + Multiple Choice
                </button>
                <button className="btn" style={{ background: 'var(--surface)' }} onClick={() => addQuestion('instruction')}>
                  + Instruction Text
                </button>
              </div>
            </div>

            {questions.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '2rem', opacity: 0.5 }}>
                No questions added yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {questions.map((q, idx) => (
                  <div key={q.id} className={styles.questionCard}>
                    <button className={styles.removeBtn} onClick={() => removeQuestion(q.id)}>
                      <Trash2 size={18} />
                    </button>
                    
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                      <span style={{ fontSize: '1.25rem', fontWeight: 600, opacity: 0.3 }}>
                        {idx + 1}.
                      </span>
                      <select
                        className="btn"
                        style={{ background: 'var(--surface-border)', opacity: 0.8, cursor: 'pointer', outline: 'none', border: 'none', appearance: 'auto' }}
                        value={q.type}
                        onChange={(e) => updateQuestion(q.id, { type: e.target.value as QuestionType })}
                      >
                        <option value="open_text">Open Text</option>
                        <option value="slider">Slider</option>
                        <option value="multiple_choice">Multiple Choice</option>
                        <option value="instruction">Instruction Text</option>
                      </select>
                    </div>

                    <div className={styles.formGroup}>
                      <input 
                        className={styles.input} 
                        placeholder={lang === 'fi' ? "Mitä haluat kysyä?" : "What do you want to ask?"}
                        value={lang === 'en' ? q.text : (q.text_fi || '')}
                        onChange={e => lang === 'en' ? updateQuestion(q.id, { text: e.target.value }) : updateQuestion(q.id, { text_fi: e.target.value })}
                      />
                    </div>

                    {q.type === 'instruction' && (
                      <div style={{ marginTop: '0.5rem', opacity: 0.7, fontSize: '0.9rem' }}>
                        This will be displayed as read-only text and not counted as a question.
                      </div>
                    )}

                    {q.type === 'slider' && (
                      <div className={styles.flexRow}>
                        <div className={styles.formGroup} style={{ flex: 1 }}>
                          <label className={styles.label}>Min Value</label>
                          <input 
                            type="number" 
                            className={styles.input} 
                            value={q.options?.min || 0}
                            onChange={e => updateQuestion(q.id, { options: { ...q.options, min: Number(e.target.value) } })}
                          />
                        </div>
                        <div className={styles.formGroup} style={{ flex: 1 }}>
                          <label className={styles.label}>Max Value</label>
                          <input 
                            type="number" 
                            className={styles.input} 
                            value={q.options?.max || 100}
                            onChange={e => updateQuestion(q.id, { options: { ...q.options, max: Number(e.target.value) } })}
                          />
                        </div>
                      </div>
                    )}

                    {q.type === 'multiple_choice' && (
                      <div className={styles.formGroup} style={{ gap: '0.8rem', display: 'flex', flexDirection: 'column' }}>
                        <div>
                          <label className={styles.label}>Options (comma separated) {lang === 'fi' && '(Finnish)'}</label>
                          <input 
                            className={styles.input} 
                            placeholder={lang === 'fi' ? "Esim. Kyllä, Ei, Ehkä" : "e.g. Yes, No, Maybe"}
                            value={lang === 'en' ? (q.options?.rawInput !== undefined ? q.options.rawInput : (Array.isArray(q.options) ? q.options.join(', ') : (q.options?.choices?.join(', ') || ''))) : (q.options_fi?.rawInput !== undefined ? q.options_fi.rawInput : (Array.isArray(q.options_fi) ? q.options_fi.join(', ') : (q.options_fi?.choices?.join(', ') || '')))}
                            onChange={e => {
                              if (lang === 'en') {
                                updateQuestion(q.id, { options: { ...(q.options || {}), rawInput: e.target.value } });
                              } else {
                                updateQuestion(q.id, { options_fi: { ...(q.options_fi || {}), rawInput: e.target.value } });
                              }
                            }}
                          />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginLeft: '0.2rem' }}>
                          <input 
                            type="checkbox" 
                            id={`multi-${q.id}`}
                            checked={q.options?.allowMultiple === true}
                            onChange={(e) => updateQuestion(q.id, { options: { ...(q.options || {}), allowMultiple: e.target.checked } })}
                            style={{ accentColor: 'var(--primary)', width: '18px', height: '18px' }}
                          />
                          <label htmlFor={`multi-${q.id}`} style={{ fontSize: '0.9rem', cursor: 'pointer', fontWeight: 500, color: 'var(--foreground)', opacity: 0.8 }}>
                            Allow respondents to select multiple options
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
