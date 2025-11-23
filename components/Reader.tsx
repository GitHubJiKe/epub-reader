import React, { useEffect, useRef, useState } from 'react';
import ePub, { Book as EpubBook, Rendition } from 'epubjs';
import { Book, ReaderSettings, ThemeType, Annotation, DEFAULT_SETTINGS } from '../types';
import { updateBookProgress, saveAnnotation, getAnnotations, deleteAnnotation } from '../services/db';
import { explainText } from '../services/geminiService';
import { 
  ChevronLeft, ChevronRight, Settings, Bookmark, X, 
  AlignJustify, ArrowLeft, BrainCircuit, Share2, Trash2 
} from 'lucide-react';
import NoteCard from './NoteCard';

interface ReaderProps {
  book: Book;
  onExit: () => void;
}

const COLOR_MAP: Record<string, string> = {
  '#fde047': 'hl-yellow',
  '#86efac': 'hl-green',
  '#93c5fd': 'hl-blue',
  '#fca5a5': 'hl-red',
};

const Reader: React.FC<ReaderProps> = ({ book, onExit }) => {
  const viewerRef = useRef<HTMLDivElement>(null);
  const renditionRef = useRef<Rendition | null>(null);
  const bookRef = useRef<EpubBook | null>(null);
  
  // Initialize settings from localStorage if available
  const [settings, setSettings] = useState<ReaderSettings>(() => {
    try {
      const saved = localStorage.getItem('lumina-reader-settings');
      return saved ? JSON.parse(saved) : DEFAULT_SETTINGS;
    } catch (e) {
      console.error("Failed to load settings from local storage", e);
      return DEFAULT_SETTINGS;
    }
  });
  
  const [showSettings, setShowSettings] = useState(false);
  const [toc, setToc] = useState<any[]>([]);
  const [showToc, setShowToc] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [progress, setProgress] = useState<number>(book.percentage || 0);
  
  // Highlighting & Context Menu
  const [selectedText, setSelectedText] = useState('');
  const [selectedCfi, setSelectedCfi] = useState('');
  const [contextMenuPos, setContextMenuPos] = useState({ x: 0, y: 0 });
  const [showContextMenu, setShowContextMenu] = useState(false);
  const [selectedColor, setSelectedColor] = useState('#fde047');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [showNoteInput, setShowNoteInput] = useState(false);

  // Export Modal
  const [exportAnnotation, setExportAnnotation] = useState<Annotation | null>(null);

  // Save settings to localStorage whenever they change
  useEffect(() => {
    localStorage.setItem('lumina-reader-settings', JSON.stringify(settings));
  }, [settings]);

  // Initialize EPUB
  useEffect(() => {
    if (!viewerRef.current) return;

    const epub = ePub(book.data);
    bookRef.current = epub;

    const rendition = epub.renderTo(viewerRef.current, {
      width: '100%',
      height: '100%',
      flow: 'paginated', // Forced paginated to prevent crash on vertical scroll
      allowScriptedContent: false,
    });
    renditionRef.current = rendition;

    // Load saved themes with !important to ensure they override book styles
    rendition.themes.register('light', { 
        body: { color: '#000000 !important', background: '#ffffff !important' },
        'p, div, span': { color: 'inherit !important', background: 'transparent !important' }
    });
    rendition.themes.register('dark', { 
        body: { color: '#d1d5db !important', background: '#111827 !important' },
        'p': { color: '#d1d5db !important' },
        'h1, h2, h3, h4, h5, h6': { color: '#f3f4f6 !important' },
        'a': { color: '#93c5fd !important' }
    });
    rendition.themes.register('sepia', { 
        body: { color: '#5c4b37 !important', background: '#f9f5eb !important' },
        'p': { color: '#5c4b37 !important' }
    });
    
    // Register Highlight Styles
    rendition.themes.default({
        'p': { 'font-family': settings.fontFamily, 'line-height': `${settings.lineHeight} !important` },
        '.hl-yellow': { 'fill': '#fde047', 'fill-opacity': '0.3', 'mix-blend-mode': 'multiply' },
        '.hl-green': { 'fill': '#86efac', 'fill-opacity': '0.3', 'mix-blend-mode': 'multiply' },
        '.hl-blue': { 'fill': '#93c5fd', 'fill-opacity': '0.3', 'mix-blend-mode': 'multiply' },
        '.hl-red': { 'fill': '#fca5a5', 'fill-opacity': '0.3', 'mix-blend-mode': 'multiply' },
    });

    // Initial Display
    const startCfi = book.progressCfi || undefined;
    rendition.display(startCfi).then(() => {
      setIsReady(true);
      applySettings(settings); // Apply initial settings
      loadAnnotations();
    });

    // Generate Locations for accurate progress
    epub.ready.then(() => {
        // Generate locations (1000 chars per location)
        return epub.locations.generate(1000);
    }).then(() => {
        // Update progress once locations are ready
        if (renditionRef.current) {
            const loc = renditionRef.current.currentLocation() as any;
            if (loc && loc.start) {
                const percent = epub.locations.percentageFromCfi(loc.start.cfi);
                setProgress(percent);
                updateBookProgress(book.id, loc.start.cfi, percent);
            }
        }
    }).catch(err => console.error("Error generating locations:", err));

    // Event Listeners
    rendition.on('relocated', (location: any) => {
      const currentCfi = location.start.cfi;
      // Try to get percentage from locations if generated, otherwise fallback to event data or 0
      let percentage = 0;
      if (bookRef.current) {
          percentage = bookRef.current.locations.percentageFromCfi(currentCfi);
      }
      
      updateBookProgress(book.id, currentCfi, percentage);
      setProgress(percentage);
    });

    rendition.on('selected', (cfiRange: string, contents: any) => {
      const range = contents.range(cfiRange);
      const text = range.toString();
      const rect = range.getBoundingClientRect();
      
      setSelectedCfi(cfiRange);
      setSelectedText(text);
      setContextMenuPos({ 
        x: rect.x + rect.width / 2, 
        y: rect.y 
      });
      setShowContextMenu(true);
      setSelectedColor('#fde047'); // Reset to default yellow on new selection
      
      // Don't deselect immediately to allow interaction
      contents.window.getSelection().removeAllRanges(); 
    });

    // Load TOC
    epub.loaded.navigation.then((nav) => {
      setToc(nav.toc);
    });

    // Cleanup
    return () => {
      if (bookRef.current) {
        bookRef.current.destroy();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]); 

  // Re-apply settings whenever they change
  useEffect(() => {
     if(renditionRef.current && isReady) {
         applySettings(settings);
     }
  }, [settings, isReady]);

  const applySettings = (newSettings: ReaderSettings) => {
    if (!renditionRef.current) return;
    
    const r = renditionRef.current;
    
    // Update default styles first
    r.themes.default({ 
        'p': { 'font-family': `${newSettings.fontFamily} !important`, 'line-height': `${newSettings.lineHeight} !important` },
        // Ensure highlight styles are preserved
        '.hl-yellow': { 'fill': '#fde047', 'fill-opacity': '0.3', 'mix-blend-mode': 'multiply' },
        '.hl-green': { 'fill': '#86efac', 'fill-opacity': '0.3', 'mix-blend-mode': 'multiply' },
        '.hl-blue': { 'fill': '#93c5fd', 'fill-opacity': '0.3', 'mix-blend-mode': 'multiply' },
        '.hl-red': { 'fill': '#fca5a5', 'fill-opacity': '0.3', 'mix-blend-mode': 'multiply' },
    });

    // Then select the theme to ensure body classes/styles are applied
    r.themes.select(newSettings.theme);
    
    // Set font size
    r.themes.fontSize(`${newSettings.fontSize}%`);
  };

  const loadAnnotations = async () => {
    if(!renditionRef.current) return;
    const notes = await getAnnotations(book.id);
    setAnnotations(notes);
    notes.forEach(note => {
        const className = COLOR_MAP[note.color] || 'hl-yellow';
        renditionRef.current?.annotations.add('highlight', note.cfiRange, {}, (e: any) => {
             console.log("Clicked annotation", note);
        }, className);
    });
  };

  // --- Handlers ---

  const handleNext = () => renditionRef.current?.next();
  const handlePrev = () => renditionRef.current?.prev();

  const addHighlight = async (color: string) => {
      if (!renditionRef.current) return;
      const note: Annotation = {
          id: crypto.randomUUID(),
          bookId: book.id,
          cfiRange: selectedCfi,
          text: selectedText,
          note: noteInput, 
          color: color,
          created: Date.now()
      };
      
      await saveAnnotation(note);
      
      const className = COLOR_MAP[color] || 'hl-yellow';
      renditionRef.current.annotations.add('highlight', selectedCfi, {}, undefined, className);
      
      setAnnotations(prev => [...prev, note]);
      closeMenu();
  };

  const handleAiExplain = async () => {
      setAiLoading(true);
      const explanation = await explainText(selectedText);
      setAiResult(explanation);
      setAiLoading(false);
  };

  const closeMenu = () => {
      setShowContextMenu(false);
      setAiResult(null);
      setNoteInput('');
      setShowNoteInput(false);
  };

  const handleColorClick = (color: string) => {
      setSelectedColor(color);
      // If we are not in note mode, apply immediately
      if (!showNoteInput) {
          addHighlight(color);
      }
  }

  // --- Render ---

  return (
    <div className={`relative w-full h-screen overflow-hidden flex flex-col select-none ${
        settings.theme === ThemeType.Dark ? 'bg-gray-900 text-gray-200' : 
        settings.theme === ThemeType.Sepia ? 'bg-[#f9f5eb] text-[#5c4b37]' : 
        'bg-white text-gray-900'
    }`}>
      
      {/* Top Bar */}
      <div className="flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-800 z-10 shadow-sm bg-opacity-90 backdrop-blur-md">
         <div className="flex items-center gap-3 overflow-hidden">
             <button onClick={onExit} className="p-2 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-full transition-colors">
                <ArrowLeft size={24} />
             </button>
             <div className="flex flex-col">
                 <h2 className="font-serif font-bold truncate max-w-[200px] md:max-w-md">{book.title}</h2>
             </div>
         </div>
         <div className="flex gap-2">
            <button onClick={() => setShowToc(!showToc)} className="p-2 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-full" title="目录">
                <AlignJustify size={24} />
            </button>
            <button onClick={() => setShowSettings(!showSettings)} className="p-2 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-full" title="设置">
                <Settings size={24} />
            </button>
         </div>
      </div>

      {/* Main Reader Area */}
      <div className="flex-1 relative z-0 flex justify-center overflow-hidden select-none">
          {/* Centered Book Container with Max Width */}
          <div className="w-full max-w-3xl h-full px-6 md:px-12 py-4 shadow-sm bg-transparent">
              <div ref={viewerRef} className="w-full h-full select-text" />
          </div>
          
          {/* Navigation Overlay - Positioned at screen edges */}
          {/* Prevent Default on MouseDown is crucial to stop selection triggering while clicking rapidly */}
          <div 
            onClick={handlePrev} 
            onMouseDown={(e) => e.preventDefault()}
            className="absolute top-0 left-0 h-full w-16 md:w-24 cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-start pl-2 md:pl-4 transition-colors z-10 select-none"
            title="上一页"
          >
              <ChevronLeft className="opacity-20 hover:opacity-80 transition-opacity" size={40} />
          </div>
          <div 
            onClick={handleNext} 
            onMouseDown={(e) => e.preventDefault()}
            className="absolute top-0 right-0 h-full w-16 md:w-24 cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-end pr-2 md:pr-4 transition-colors z-10 select-none"
            title="下一页"
          >
              <ChevronRight className="opacity-20 hover:opacity-80 transition-opacity" size={40} />
          </div>
      </div>

      {/* Bottom Status Bar */}
      <div className="h-8 border-t border-gray-200 dark:border-gray-800 flex justify-between items-center px-6 text-xs text-gray-500 dark:text-gray-400 select-none bg-opacity-90 backdrop-blur-sm z-10">
          <span className="truncate max-w-[40%]">{book.author}</span>
          <span className="font-mono">{Math.round(progress * 100)}%</span>
      </div>

      {/* Settings Panel */}
      {showSettings && (
          <div className="absolute top-16 right-4 w-72 bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700 p-4 z-50 animate-in fade-in slide-in-from-top-4">
              <h3 className="font-bold mb-4 text-sm uppercase tracking-wider text-gray-500">外观设置</h3>
              
              {/* Themes */}
              <div className="flex gap-2 mb-6">
                  <button 
                    onClick={() => setSettings({...settings, theme: ThemeType.Light})}
                    className={`flex-1 h-10 rounded-lg border flex items-center justify-center ${settings.theme === ThemeType.Light ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-gray-300 bg-white text-black'}`}
                  >明亮</button>
                  <button 
                    onClick={() => setSettings({...settings, theme: ThemeType.Sepia})}
                    className={`flex-1 h-10 rounded-lg border flex items-center justify-center bg-[#f9f5eb] text-[#5c4b37] ${settings.theme === ThemeType.Sepia ? 'border-amber-500 ring-2 ring-amber-200' : 'border-gray-300'}`}
                  >护眼</button>
                   <button 
                    onClick={() => setSettings({...settings, theme: ThemeType.Dark})}
                    className={`flex-1 h-10 rounded-lg border flex items-center justify-center bg-gray-900 text-white ${settings.theme === ThemeType.Dark ? 'border-indigo-500 ring-2 ring-indigo-900' : 'border-gray-700'}`}
                  >暗黑</button>
              </div>

              {/* Font Size */}
              <div className="mb-6">
                  <div className="flex justify-between text-sm mb-2">
                      <span>字号</span>
                      <span>{settings.fontSize}%</span>
                  </div>
                  <input 
                    type="range" min="80" max="200" step="10" 
                    value={settings.fontSize}
                    onChange={(e) => setSettings({...settings, fontSize: Number(e.target.value)})}
                    className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer dark:bg-gray-700 accent-indigo-600"
                  />
              </div>
          </div>
      )}

      {/* TOC Sidebar */}
      {showToc && (
          <div className="absolute inset-y-0 left-0 w-80 bg-white dark:bg-gray-800 shadow-2xl z-50 transform transition-transform border-r border-gray-200 dark:border-gray-700 flex flex-col">
              <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
                  <h3 className="font-bold text-lg">目录</h3>
                  <button onClick={() => setShowToc(false)}><X size={20} /></button>
              </div>
              <div className="overflow-y-auto flex-1 p-2">
                  {toc.map((item, idx) => (
                      <button 
                        key={idx}
                        onClick={() => {
                            renditionRef.current?.display(item.href);
                            setShowToc(false);
                        }}
                        className="w-full text-left p-3 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg text-sm transition-colors"
                      >
                          {item.label}
                      </button>
                  ))}
              </div>
              
              {/* Annotations List */}
               <div className="p-4 border-t border-gray-200 dark:border-gray-700 max-h-1/3 overflow-y-auto bg-gray-50 dark:bg-gray-900">
                  <h4 className="text-xs font-bold uppercase text-gray-500 mb-2">书签与笔记</h4>
                  {annotations.length === 0 && <p className="text-xs text-gray-400 italic">暂无笔记。</p>}
                  {annotations.map(ann => (
                      <div key={ann.id} className="mb-3 p-2 bg-white dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700 shadow-sm relative group">
                          <div className="flex items-center gap-2 mb-1">
                                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: ann.color }}></div>
                                <p 
                                    className="text-xs line-clamp-2 cursor-pointer hover:text-indigo-500 flex-1"
                                    onClick={() => {
                                        renditionRef.current?.display(ann.cfiRange);
                                        setShowToc(false);
                                    }}
                                >
                                    "{ann.text}"
                                </p>
                          </div>
                          {ann.note && <p className="mt-1 text-xs text-gray-500 italic border-l-2 border-indigo-500 pl-2">{ann.note}</p>}
                          
                          <div className="flex justify-end gap-2 mt-2 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button onClick={() => setExportAnnotation(ann)} title="导出卡片">
                                  <Share2 size={12} />
                              </button>
                              <button onClick={async () => {
                                  await deleteAnnotation(ann.id);
                                  renditionRef.current?.annotations.remove(ann.cfiRange, 'highlight');
                                  setAnnotations(prev => prev.filter(a => a.id !== ann.id));
                              }} className="text-red-500">
                                  <Trash2 size={12} />
                              </button>
                          </div>
                      </div>
                  ))}
               </div>
          </div>
      )}

      {/* Context Menu (Highlight/Note/AI) */}
      {showContextMenu && (
          <div 
            className="fixed z-50 bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-200 dark:border-gray-700 p-2 flex flex-col gap-2 w-72 animate-in zoom-in-95"
            style={{ 
                left: Math.min(Math.max(contextMenuPos.x - 144, 10), window.innerWidth - 300), 
                top: Math.min(Math.max(contextMenuPos.y - 120, 10), window.innerHeight - 300) 
            }}
          >
              <div className="flex justify-between items-center border-b border-gray-100 dark:border-gray-700 pb-2 mb-1">
                  <span className="text-xs font-bold text-gray-400">选中文字</span>
                  <button onClick={closeMenu}><X size={14} /></button>
              </div>

              {!aiResult && !showNoteInput && (
                  <>
                      {/* Color Pickers */}
                      <div className="flex justify-around mb-2">
                          {Object.keys(COLOR_MAP).map(color => (
                              <button 
                                key={color}
                                className={`w-6 h-6 rounded-full border border-gray-300 shadow-sm hover:scale-110 transition-transform ${selectedColor === color ? 'ring-2 ring-indigo-500 ring-offset-2' : ''}`}
                                style={{ backgroundColor: color }}
                                onClick={() => handleColorClick(color)}
                              />
                          ))}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button 
                            onClick={() => setShowNoteInput(true)}
                            className="flex items-center justify-center gap-1 p-2 text-xs bg-gray-100 dark:bg-gray-700 rounded hover:bg-gray-200"
                        >
                            <Bookmark size={14} /> 笔记
                        </button>
                        <button 
                            onClick={handleAiExplain}
                            disabled={aiLoading}
                            className="flex items-center justify-center gap-1 p-2 text-xs bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded hover:bg-indigo-100"
                        >
                            <BrainCircuit size={14} /> 
                            {aiLoading ? '思考中...' : 'AI 解读'}
                        </button>
                      </div>
                  </>
              )}

              {/* Note Input Mode */}
              {showNoteInput && (
                  <div className="flex flex-col gap-2">
                      <div className="flex justify-between items-center px-1">
                        <span className="text-xs text-gray-500">高亮颜色</span>
                        <div className="flex gap-1">
                             {Object.keys(COLOR_MAP).map(color => (
                              <button 
                                key={color}
                                className={`w-4 h-4 rounded-full border border-gray-300 ${selectedColor === color ? 'ring-1 ring-black dark:ring-white' : ''}`}
                                style={{ backgroundColor: color }}
                                onClick={() => setSelectedColor(color)}
                              />
                          ))}
                        </div>
                      </div>
                      <textarea 
                        className="w-full p-2 text-sm border rounded dark:bg-gray-900 dark:border-gray-600"
                        rows={3}
                        placeholder="添加您的想法..."
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        autoFocus
                      />
                      <button 
                        onClick={() => addHighlight(selectedColor)}
                        className="w-full bg-indigo-600 text-white py-1 rounded text-sm hover:bg-indigo-700"
                      >
                          保存高亮与笔记
                      </button>
                  </div>
              )}

              {/* AI Result Mode */}
              {aiResult && (
                  <div className="bg-indigo-50 dark:bg-indigo-900/20 p-3 rounded text-sm leading-relaxed max-h-48 overflow-y-auto">
                      <h4 className="font-bold text-indigo-700 dark:text-indigo-300 text-xs mb-1 flex items-center gap-1">
                          <BrainCircuit size={12} /> AI 深度解读
                      </h4>
                      {aiResult}
                  </div>
              )}
          </div>
      )}

      {/* Note Export Card Modal */}
      {exportAnnotation && (
          <NoteCard 
            annotation={exportAnnotation} 
            bookTitle={book.title} 
            author={book.author}
            onClose={() => setExportAnnotation(null)} 
          />
      )}

    </div>
  );
};

export default Reader;