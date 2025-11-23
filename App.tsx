import React, { useState } from 'react';
import Library from './components/Library';
import Reader from './components/Reader';
import { Book } from './types';

const App: React.FC = () => {
  const [currentBook, setCurrentBook] = useState<Book | null>(null);

  return (
    <div className="font-sans antialiased text-gray-900 dark:text-gray-100">
      {currentBook ? (
        <Reader 
          book={currentBook} 
          onExit={() => setCurrentBook(null)} 
        />
      ) : (
        <Library onSelectBook={setCurrentBook} />
      )}
    </div>
  );
};

export default App;