import React, { useRef, useState, useEffect } from 'react';
import ePub from 'epubjs';
import { Book } from '../types';
import { saveBook, getAllBooks, deleteBook } from '../services/db';
import { BookOpen, Trash2, Plus, Clock } from 'lucide-react';

interface LibraryProps {
  onSelectBook: (book: Book) => void;
}

const Library: React.FC<LibraryProps> = ({ onSelectBook }) => {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadLibrary();
  }, []);

  const loadLibrary = async () => {
    const loadedBooks = await getAllBooks();
    // Sort by last read (desc)
    setBooks(loadedBooks.sort((a, b) => (b.lastRead || 0) - (a.lastRead || 0)));
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setLoading(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const bookObj = ePub(arrayBuffer);
      const metadata = await bookObj.loaded.metadata;
      
      // Try to get cover
      let coverUrl = '';
      try {
        const coverUrlObj = await bookObj.coverUrl();
        if (coverUrlObj) {
            // Need to fetch blob and convert to base64 to store in indexedDB safely
             const response = await fetch(coverUrlObj);
             const blob = await response.blob();
             coverUrl = await new Promise((resolve) => {
                 const reader = new FileReader();
                 reader.onloadend = () => resolve(reader.result as string);
                 reader.readAsDataURL(blob);
             });
        }
      } catch (e) {
        console.warn("Could not load cover", e);
      }

      const newBook: Book = {
        id: crypto.randomUUID(),
        title: metadata.title || file.name.replace('.epub', ''),
        author: metadata.creator || '佚名',
        data: arrayBuffer,
        addedAt: Date.now(),
        lastRead: Date.now(),
        cover: coverUrl,
        percentage: 0
      };

      await saveBook(newBook);
      await loadLibrary();
    } catch (err) {
      alert('加载 EPUB 文件失败，请尝试其他文件。');
      console.error(err);
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (confirm('您确定要删除这本书吗？')) {
        await deleteBook(id);
        loadLibrary();
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-8">
      <div className="max-w-6xl mx-auto">
        <header className="flex justify-between items-center mb-10">
          <div>
             <h1 className="text-4xl font-serif font-bold text-gray-800 dark:text-gray-100 mb-2">我的书架</h1>
             <p className="text-gray-500 dark:text-gray-400">管理并阅读您的 EPUB 电子书收藏</p>
          </div>
          
          <div>
            <input
              type="file"
              accept=".epub"
              ref={fileInputRef}
              className="hidden"
              onChange={handleFileUpload}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={loading}
              className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 rounded-xl shadow-lg transition-transform active:scale-95 disabled:opacity-50"
            >
              {loading ? (
                <span>处理中...</span>
              ) : (
                <>
                  <Plus size={20} />
                  <span>导入书籍</span>
                </>
              )}
            </button>
          </div>
        </header>

        {books.length === 0 && !loading ? (
          <div className="flex flex-col items-center justify-center h-64 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-2xl bg-white dark:bg-gray-800/50">
             <BookOpen size={48} className="text-gray-300 mb-4" />
             <p className="text-gray-500">暂无书籍。导入 EPUB 文件开始阅读。</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
            {books.map((book) => (
              <div
                key={book.id}
                onClick={() => onSelectBook(book)}
                className="group relative flex flex-col bg-white dark:bg-gray-800 rounded-xl shadow-sm hover:shadow-xl transition-all duration-300 cursor-pointer overflow-hidden border border-gray-200 dark:border-gray-700"
              >
                <div className="aspect-[2/3] w-full bg-gray-200 dark:bg-gray-700 relative overflow-hidden">
                  {book.cover ? (
                    <img src={book.cover} alt={book.title} className="w-full h-full object-cover transition-transform group-hover:scale-105" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                        <BookOpen size={40} className="text-gray-400 mb-2" />
                        <span className="text-xs text-gray-400 uppercase font-bold tracking-wider">{book.title.substring(0,20)}</span>
                    </div>
                  )}
                  
                  {/* Progress Bar Overlay */}
                  {book.percentage ? (
                    <div className="absolute bottom-0 left-0 w-full h-1 bg-gray-800/20">
                        <div className="h-full bg-indigo-500" style={{ width: `${book.percentage * 100}%`}}></div>
                    </div>
                  ) : null}

                  <button 
                    onClick={(e) => handleDelete(e, book.id)}
                    className="absolute top-2 right-2 p-2 bg-black/50 hover:bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                
                <div className="p-4 flex flex-col flex-1">
                  <h3 className="font-bold text-gray-800 dark:text-gray-100 line-clamp-2 mb-1" title={book.title}>
                    {book.title}
                  </h3>
                  <p className="text-sm text-gray-500 dark:text-gray-400 line-clamp-1 mb-3">{book.author}</p>
                  
                  <div className="mt-auto flex items-center justify-between text-xs text-gray-400">
                    <span className="flex items-center gap-1">
                        <Clock size={12} />
                        已读 {Math.round((book.percentage || 0) * 100)}%
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Library;