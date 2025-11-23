import React, { useRef } from 'react';
import { Annotation } from '../types';
import * as htmlToImage from 'html-to-image';

interface NoteCardProps {
  annotation: Annotation;
  bookTitle: string;
  author: string;
  onClose: () => void;
}

const NoteCard: React.FC<NoteCardProps> = ({ annotation, bookTitle, author, onClose }) => {
  const cardRef = useRef<HTMLDivElement>(null);

  const downloadCard = async () => {
    if (!cardRef.current) return;
    try {
      const dataUrl = await htmlToImage.toPng(cardRef.current, { quality: 0.95, pixelRatio: 2 });
      const link = document.createElement('a');
      link.download = `note-${Date.now()}.png`;
      link.href = dataUrl;
      link.click();
      onClose();
    } catch (err) {
      console.error('Failed to export image', err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center">
            <h3 className="text-lg font-bold">导出笔记</h3>
            <button onClick={onClose} className="text-gray-500 hover:text-gray-700">关闭</button>
        </div>
        
        <div className="flex-1 overflow-auto p-8 bg-gray-100 dark:bg-gray-950 flex justify-center">
             {/* The Card Element to Snapshot */}
            <div 
                ref={cardRef} 
                className="bg-gradient-to-br from-indigo-500 to-purple-600 p-8 rounded-xl text-white shadow-2xl w-full max-w-sm aspect-[3/4] flex flex-col justify-between relative overflow-hidden"
            >
                {/* Background Pattern */}
                <div className="absolute top-0 left-0 w-full h-full opacity-10 pointer-events-none" 
                    style={{ backgroundImage: 'radial-gradient(circle, #ffffff 1px, transparent 1px)', backgroundSize: '20px 20px' }}
                ></div>

                <div className="relative z-10">
                    <span className="text-xs uppercase tracking-[0.2em] opacity-70">原文</span>
                    <blockquote className="mt-4 text-xl font-serif leading-relaxed italic border-l-4 border-white/30 pl-4">
                        "{annotation.text.substring(0, 300)}{annotation.text.length > 300 ? '...' : ''}"
                    </blockquote>
                    
                    {annotation.note && (
                        <div className="mt-6 bg-white/10 backdrop-blur-md p-4 rounded-lg">
                            <span className="text-xs uppercase tracking-wider opacity-70 block mb-1">我的笔记</span>
                            <p className="text-sm font-medium">{annotation.note}</p>
                        </div>
                    )}
                </div>

                <div className="relative z-10 pt-8 border-t border-white/20 mt-8">
                    <h4 className="font-bold text-lg truncate">{bookTitle}</h4>
                    <p className="text-sm opacity-80">{author}</p>
                    <div className="absolute bottom-0 right-0 opacity-50 text-xs">Lumina Reader</div>
                </div>
            </div>
        </div>

        <div className="p-4 border-t border-gray-100 dark:border-gray-800 flex justify-end gap-3">
             <button onClick={onClose} className="px-4 py-2 text-gray-600 dark:text-gray-300">取消</button>
             <button onClick={downloadCard} className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">下载图片</button>
        </div>
      </div>
    </div>
  );
};

export default NoteCard;