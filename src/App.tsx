import React, { useState, useEffect, useRef } from 'react';
import { Github, LogOut, Sparkles, Image as ImageIcon, Loader2, Wand2, Download, RefreshCw } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { GoogleGenAI } from "@google/genai";

interface GitHubUser {
  login: string;
  avatar_url: string;
  name: string;
  bio: string;
  html_url: string;
}

export default function App() {
  const [user, setUser] = useState<GitHubUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [isConnecting, setIsConnecting] = useState(false);
  
  // GitHub Repositories State
  const [repos, setRepos] = useState<any[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<any | null>(null);
  const [repoContents, setRepoContents] = useState<any[]>([]);
  const [isLoadingRepos, setIsLoadingRepos] = useState(false);
  const [isLoadingContents, setIsLoadingContents] = useState(false);
  
  // AI Image Editing State
  const [sourceImage, setSourceImage] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [resultImage, setResultImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchUser();
    
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        fetchUser();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const fetchUser = async () => {
    console.log("App: Fetching user...");
    try {
      // Use relative path for maximum compatibility
      const res = await fetch('/api/github/user');
      console.log("App: User fetch status:", res.status);
      if (res.ok) {
        const data = await res.json();
        setUser(data);
        fetchRepos(); // Fetch repos after user is authenticated
      } else {
        // 401 is expected if not logged in
        if (res.status !== 401) {
          const text = await res.text().catch(() => "No body");
          console.warn(`User fetch failed (${res.status}):`, text);
        }
        setUser(null);
      }
    } catch (err: any) {
      console.error("Fetch user error:", err.message || err);
    } finally {
      setLoading(false);
    }
  };

  const fetchRepos = async () => {
    setIsLoadingRepos(true);
    try {
      const res = await fetch('/api/github/repos');
      if (res.ok) {
        const data = await res.json();
        setRepos(data);
        
        // Automatically look for "decks" repo
        const decksRepo = data.find((r: any) => r.name.toLowerCase() === 'decks');
        if (decksRepo) {
          handleSelectRepo(decksRepo);
        }
      }
    } catch (err) {
      console.error("Fetch repos error:", err);
    } finally {
      setIsLoadingRepos(false);
    }
  };

  const handleSelectRepo = async (repo: any) => {
    setSelectedRepo(repo);
    setIsLoadingContents(true);
    try {
      const res = await fetch(`/api/github/repos/${repo.owner.login}/${repo.name}/contents`);
      if (res.ok) {
        const data = await res.json();
        setRepoContents(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error("Fetch contents error:", err);
    } finally {
      setIsLoadingContents(false);
    }
  };

  const handleSelectFile = async (file: any) => {
    if (file.type === 'file' && (file.name.match(/\.(jpg|jpeg|png|gif|webp)$/i))) {
      // For GitHub images, we need to fetch the raw content or use download_url
      // But since we need base64 for Gemini, we'll fetch it and convert
      try {
        setIsProcessing(true);
        const res = await fetch(file.download_url);
        const blob = await res.blob();
        const reader = new FileReader();
        reader.onloadend = () => {
          setSourceImage(reader.result as string);
          setResultImage(null);
          setIsProcessing(false);
        };
        reader.readAsDataURL(blob);
      } catch (err) {
        console.error("Error loading file:", err);
        setIsProcessing(false);
      }
    }
  };

  const handleConnect = async () => {
    setIsConnecting(true);
    try {
      const res = await fetch('/api/auth/github/url');
      if (!res.ok) {
        const errorText = await res.text().catch(() => "Unknown error");
        throw new Error(`Server error (${res.status}): ${errorText}`);
      }
      const data = await res.json();
      if (!data.url) throw new Error("No authorization URL returned from server");
      
      console.log("Opening GitHub OAuth:", data.url);
      window.open(data.url, 'github_oauth', 'width=600,height=700');
    } catch (err: any) {
      console.error("Auth URL error:", err.message || err);
      alert(`Connection failed: ${err.message}`);
    } finally {
      setIsConnecting(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/logout', { method: 'POST' });
    setUser(null);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setSourceImage(reader.result as string);
        setResultImage(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const processImage = async () => {
    if (!sourceImage || !prompt) return;
    
    setIsProcessing(true);
    setError(null);
    
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const base64Data = sourceImage.split(',')[1];
      
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            {
              inlineData: {
                data: base64Data,
                mimeType: 'image/png',
              },
            },
            {
              text: prompt,
            },
          ],
        },
      });

      let foundImage = false;
      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData) {
          setResultImage(`data:image/png;base64,${part.inlineData.data}`);
          foundImage = true;
          break;
        }
      }

      if (!foundImage) {
        setError("AI didn't return an image. Try a different prompt.");
      }
    } catch (err: any) {
      console.error("AI Error:", err);
      setError(err.message || "Something went wrong with the AI processing.");
    } finally {
      setIsProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fdfcfb]">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
      </div>
    );
  }

  return (
    <div className="min-h-screen p-6 md:p-12 max-w-6xl mx-auto">
      {/* Header */}
      <header className="flex justify-between items-center mb-16">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-black rounded-xl flex items-center justify-center text-white">
            <Github className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-black tracking-tight">GITHUB AI STUDIO</h1>
        </div>
        
        {user ? (
          <div className="flex items-center gap-4">
            <div className="hidden md:block text-right">
              <p className="text-sm font-semibold">{user.name || user.login}</p>
              <p className="text-xs text-zinc-500">@{user.login}</p>
            </div>
            <img 
              src={user.avatar_url} 
              alt={user.login} 
              className="w-10 h-10 rounded-full border border-zinc-200"
              referrerPolicy="no-referrer"
            />
            <button 
              onClick={handleLogout}
              className="p-2 hover:bg-zinc-100 rounded-full transition-colors text-zinc-500"
              title="Logout"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        ) : (
          <button
            onClick={handleConnect}
            disabled={isConnecting}
            className="flex items-center gap-2 bg-black text-white px-6 py-2.5 rounded-full font-medium hover:bg-zinc-800 transition-all disabled:opacity-50"
          >
            {isConnecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Github className="w-4 h-4" />}
            Connect GitHub
          </button>
        )}
      </header>

      <main>
        {!user ? (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center py-20"
          >
            <h2 className="font-display text-5xl md:text-7xl font-black mb-6 leading-tight">
              AI Powered <br />
              <span className="italic text-zinc-400">Creative Suite</span>
            </h2>
            <p className="text-zinc-500 max-w-lg mx-auto mb-10 text-lg">
              Connect your GitHub account to access your profile assets and use Gemini 2.5 Flash Image to transform them with AI.
            </p>
            <button
              onClick={handleConnect}
              className="bg-black text-white px-10 py-4 rounded-full text-lg font-bold hover:scale-105 transition-transform shadow-xl shadow-black/10"
            >
              Get Started
            </button>
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            {/* Left Column: Editor */}
            <div className="lg:col-span-7 space-y-8">
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold uppercase tracking-widest text-zinc-400">Studio Editor</h3>
                  {sourceImage && (
                    <button 
                      onClick={() => {
                        setSourceImage(null);
                        setResultImage(null);
                        setPrompt('');
                      }}
                      className="text-xs font-bold text-red-500 hover:underline"
                    >
                      Reset
                    </button>
                  )}
                </div>
                
                <div 
                  className={`aspect-square rounded-3xl border-2 border-dashed border-zinc-200 flex flex-col items-center justify-center overflow-hidden relative group transition-all ${!sourceImage ? 'hover:border-zinc-400 cursor-pointer' : ''}`}
                  onClick={() => !sourceImage && fileInputRef.current?.click()}
                >
                  {sourceImage ? (
                    <>
                      <img 
                        src={resultImage || sourceImage} 
                        alt="Preview" 
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <AnimatePresence>
                        {isProcessing && (
                          <motion.div 
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-black/40 backdrop-blur-sm flex flex-col items-center justify-center text-white"
                          >
                            <Loader2 className="w-10 h-10 animate-spin mb-4" />
                            <p className="font-bold tracking-tight">AI is crafting your image...</p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </>
                  ) : (
                    <div className="text-center p-8">
                      <div className="w-16 h-16 bg-zinc-100 rounded-2xl flex items-center justify-center mx-auto mb-4 text-zinc-400">
                        <ImageIcon className="w-8 h-8" />
                      </div>
                      <p className="font-bold text-lg mb-1">Upload an image</p>
                      <p className="text-sm text-zinc-400">Drag and drop or click to browse</p>
                    </div>
                  )}
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    onChange={handleImageUpload} 
                    className="hidden" 
                    accept="image/*"
                  />
                </div>
              </section>

              <section className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-zinc-400">
                  <Sparkles className="w-4 h-4" />
                  <span>AI Prompt</span>
                </div>
                <div className="relative">
                  <textarea
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="e.g., 'Add a retro 80s filter', 'Turn this into a pixel art avatar', 'Make it look like a pencil sketch'..."
                    className="w-full bg-white border border-zinc-200 rounded-2xl p-6 min-h-[120px] focus:ring-2 focus:ring-black focus:border-transparent outline-none transition-all resize-none text-lg"
                  />
                  <button
                    onClick={processImage}
                    disabled={!sourceImage || !prompt || isProcessing}
                    className="absolute bottom-4 right-4 bg-black text-white p-3 rounded-xl hover:scale-105 transition-all disabled:opacity-30 disabled:hover:scale-100 shadow-lg"
                  >
                    <Wand2 className="w-6 h-6" />
                  </button>
                </div>
                {error && (
                  <p className="text-sm text-red-500 font-medium">{error}</p>
                )}
              </section>
            </div>

            {/* Right Column: Profile & Repositories */}
            <div className="lg:col-span-5 space-y-8">
              <section className="glass rounded-3xl p-8 space-y-6">
                <div className="flex items-center gap-4">
                  <img 
                    src={user.avatar_url} 
                    alt={user.login} 
                    className="w-16 h-16 rounded-2xl object-cover border border-zinc-100"
                    referrerPolicy="no-referrer"
                  />
                  <div>
                    <h4 className="font-bold text-xl leading-tight">{user.name || user.login}</h4>
                    <p className="text-zinc-500">@{user.login}</p>
                  </div>
                </div>
                
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">Repositories</p>
                    {isLoadingRepos && <Loader2 className="w-3 h-3 animate-spin text-zinc-400" />}
                  </div>
                  
                  <div className="max-h-40 overflow-y-auto space-y-1 pr-2 custom-scrollbar">
                    {repos.map((repo) => (
                      <button
                        key={repo.id}
                        onClick={() => handleSelectRepo(repo)}
                        className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${selectedRepo?.id === repo.id ? 'bg-black text-white' : 'hover:bg-zinc-100'}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="truncate font-medium">{repo.name}</span>
                          {repo.private && <span className="text-[10px] opacity-50 uppercase">Private</span>}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {selectedRepo && (
                  <div className="space-y-4 pt-4 border-t border-zinc-100">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">
                        {selectedRepo.name} Contents
                      </p>
                      {isLoadingContents && <Loader2 className="w-3 h-3 animate-spin text-zinc-400" />}
                    </div>
                    
                    <div className="max-h-60 overflow-y-auto space-y-1 pr-2 custom-scrollbar">
                      {repoContents.length === 0 ? (
                        <p className="text-xs text-zinc-400 italic">No files found or loading...</p>
                      ) : (
                        repoContents.map((file) => {
                          const isImage = file.name.match(/\.(jpg|jpeg|png|gif|webp)$/i);
                          return (
                            <button
                              key={file.sha}
                              onClick={() => handleSelectFile(file)}
                              disabled={!isImage && file.type !== 'dir'}
                              className={`w-full text-left px-3 py-2 rounded-lg text-sm flex items-center gap-2 transition-colors ${isImage ? 'hover:bg-zinc-100' : 'opacity-40 cursor-not-allowed'}`}
                            >
                              {isImage ? <ImageIcon className="w-3 h-3" /> : <Loader2 className="w-3 h-3" />}
                              <span className="truncate">{file.name}</span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
                
                <div className="space-y-2 pt-4 border-t border-zinc-100">
                  <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">Quick Actions</p>
                  <div className="grid grid-cols-2 gap-3">
                    <button 
                      onClick={() => setSourceImage(user.avatar_url)}
                      className="flex items-center justify-center gap-2 bg-zinc-100 hover:bg-zinc-200 py-3 rounded-xl text-sm font-bold transition-colors"
                    >
                      <RefreshCw className="w-4 h-4" />
                      Edit Avatar
                    </button>
                    <button 
                      disabled={!resultImage}
                      onClick={() => {
                        if (resultImage) {
                          const link = document.createElement('a');
                          link.href = resultImage;
                          link.download = 'ai-github-art.png';
                          link.click();
                        }
                      }}
                      className="flex items-center justify-center gap-2 bg-zinc-100 hover:bg-zinc-200 py-3 rounded-xl text-sm font-bold transition-colors disabled:opacity-30"
                    >
                      <Download className="w-4 h-4" />
                      Download
                    </button>
                  </div>
                </div>
              </section>

              <div className="p-8 bg-black text-white rounded-3xl">
                <h5 className="font-display text-2xl font-black italic mb-2">Pro Tip</h5>
                <p className="text-zinc-400 text-sm leading-relaxed">
                  The Gemini 2.5 Flash Image model is excellent at following specific stylistic instructions. Try combining a style with a color palette for the best results!
                </p>
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="mt-20 pt-8 border-t border-zinc-100 text-center text-zinc-400 text-sm">
        <p>&copy; {new Date().getFullYear()} GitHub AI Studio. Powered by Gemini 2.5 Flash Image.</p>
      </footer>
    </div>
  );
}
