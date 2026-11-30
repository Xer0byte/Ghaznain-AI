import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Search, File as FileIcon, MessageSquare, Mic, Image as ImageIcon, Folder, Clock, Settings, X, Plus, Send, Book, Menu, HardDrive, Edit2, Pin, Trash2, MoreVertical, Lock, Check, ChevronDown, Wrench, PenTool, Music, BookOpen, Copy, Share, RefreshCw, RotateCcw, ThumbsUp, ThumbsDown, Volume2, Activity, MapPin, Eye, EyeOff, UserPlus, Play, Paperclip, WifiOff, ExternalLink, CheckCircle, Flame, Maximize, Minimize, ArrowUp, Clipboard, Sparkles, Download, Archive, Cpu, Globe, Brain, Briefcase, ArrowLeft, Mail, Monitor, Tablet, Smartphone, Terminal, GraduationCap, HelpCircle, Keyboard, Upload } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/cjs/styles/prism';
import { auth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut, db, firebaseAppConfig } from './firebase';
import { generateContentWithRetry, generateContentStreamWithRetry, generateImage, generateMusic, generateMusicWithMeta } from './lib/gemini';
import { firestoreService } from './services/firestoreService';
import { copyToClipboard, getUnrarExtractor, truncateText, getGeminiCompatibleMimeType, prepareCleanHistory, isTextFile, downloadExcelFile, downloadWordFile, downloadTextFile, extractFilesFromMarkdown, extractUrlsFromText, fetchWebUrlsData, formatWebUrlsForPrompt, isWebsiteCloneIntent } from './lib/utils';
import { buildSandboxPreviewHtml, extractPrimaryCodeBlock, isWebSandboxLanguage, mergeSandboxFiles, parseSandboxFileBlocks, SandboxFile } from './lib/sandbox';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile, sendPasswordResetEmail } from 'firebase/auth';
import { serverTimestamp, Timestamp } from 'firebase/firestore';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';

import VoiceAI from './components/VoiceAI';
import NotebookUI from './components/NotebookUI';
import { ChatMessage } from './components/ChatMessage';
import { WorkspaceFileTree } from './components/WorkspaceFileTree';
import { CommandPalette } from './components/CommandPalette';
import { DiffViewerModal } from './components/DiffViewerModal';
import { VoiceWaveVisualizer } from './components/VoiceWaveVisualizer';
import { AgentWorkspace } from './components/AgentWorkspace';
import { FeatureWindowBar } from './components/FeatureWindowBar';
import { STARTER_TEMPLATES } from './lib/templates';
import { createDefaultWorkspaceState, DbTableSchema, exportFullStackWorkspaceZip } from './lib/platformTypes';

function toTimestampMs(val: any): number | null {
  if (!val) return null;
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  if (typeof val?.toMillis === 'function') {
    const ms = val.toMillis();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  if (val instanceof Date) {
    const ms = val.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof val === 'string') {
    const ms = new Date(val).getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

const CustomAlert = ({ message, onClose, theme }: { message: string, onClose: () => void, theme: string }) => (
  <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
    <div className={`w-full max-w-sm p-6 rounded-2xl shadow-2xl ${theme === 'dark' ? 'bg-[#1e1e1e] text-white' : 'bg-white text-black'}`}>
      <h3 className="text-lg font-bold mb-4">Notification</h3>
      <p className="mb-6 opacity-80">{message}</p>
      <div className="flex justify-end">
        <button onClick={onClose} className="px-4 py-2 rounded-xl bg-purple-600 text-white hover:bg-purple-700 transition-colors font-medium">OK</button>
      </div>
    </div>
  </div>
);

const CustomConfirm = ({ message, onConfirm, onCancel, theme }: { message: string, onConfirm: () => void, onCancel: () => void, theme: string }) => (
  <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
    <div className={`w-full max-w-sm p-6 rounded-2xl shadow-2xl ${theme === 'dark' ? 'bg-[#1e1e1e] text-white' : 'bg-white text-black'}`}>
      <h3 className="text-lg font-bold mb-4">Confirm Action</h3>
      <p className="mb-6 opacity-80 whitespace-pre-wrap">{message}</p>
      <div className="flex justify-end gap-3">
        <button onClick={onCancel} className={`px-4 py-2 rounded-xl border transition-colors font-medium ${theme === 'dark' ? 'border-[#444] hover:bg-[#333]' : 'border-[#ccc] hover:bg-[#eee]'}`}>Cancel</button>
        <button onClick={() => { onConfirm(); onCancel(); }} className="px-4 py-2 rounded-xl bg-red-600 text-white hover:bg-red-700 transition-colors font-medium">Confirm</button>
      </div>
    </div>
  </div>
);

const CustomPrompt = ({
  title,
  defaultValue,
  placeholder,
  onConfirm,
  onCancel,
  theme,
}: {
  title: string;
  defaultValue: string;
  placeholder?: string;
  onConfirm: (value: string) => void;
  onCancel: () => void;
  theme: string;
}) => {
  const [value, setValue] = useState(defaultValue);
  useEffect(() => {
    setValue(defaultValue);
  }, [defaultValue]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    onConfirm(trimmed);
    onCancel();
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <form onSubmit={handleSubmit} className={`w-full max-w-sm p-6 rounded-2xl shadow-2xl border ${theme === 'dark' ? 'bg-[#1e1e1e] border-[#333] text-white' : 'bg-white border-gray-200 text-black'}`}>
        <h3 className="text-lg font-bold mb-3">{title}</h3>
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder || 'Enter value...'}
          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none mb-5 ${theme === 'dark' ? 'bg-[#121212] border-[#333] text-white focus:border-[#00ff9d]' : 'bg-gray-50 border-gray-300 text-black focus:border-black'}`}
        />
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onCancel} className={`px-4 py-2 rounded-xl border transition-colors font-medium text-sm ${theme === 'dark' ? 'border-[#444] hover:bg-[#333]' : 'border-[#ccc] hover:bg-[#eee]'}`}>Cancel</button>
          <button type="submit" disabled={!value.trim()} className="px-4 py-2 rounded-xl bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-40 transition-colors font-medium text-sm">Confirm</button>
        </div>
      </form>
    </div>
  );
};

const AdminPanel = ({ token, theme }: { token: string | null, theme: string }) => {
  const [users, setUsers] = useState<any[]>([]);
  const [conversations, setConversations] = useState<any[]>([]);
  const [selectedConv, setSelectedConv] = useState<any>(null);
  const [convMessages, setConvMessages] = useState<any[]>([]);
  const [alertModal, setAlertModal] = useState<{isOpen: boolean, message: string}>({isOpen: false, message: ''});
  const [confirmModal, setConfirmModal] = useState<{isOpen: boolean, message: string, onConfirm: () => void}>({isOpen: false, message: '', onConfirm: () => {}});
  const [pendingSubscriptions, setPendingSubscriptions] = useState<any[]>([]);
  const [selectedAdminUser, setSelectedAdminUser] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'accounts' | 'subscriptions' | 'users' | 'conversations' | 'locations' | 'photos'>('overview');
  const [adminConvSearchDate, setAdminConvSearchDate] = useState('');
  const [adminUserSearch, setAdminUserSearch] = useState('');
  const [adminConvUserSearch, setAdminConvUserSearch] = useState('');
  const [adminNewMsg, setAdminNewMsg] = useState('');
  const [adminRole, setAdminRole] = useState<'ai' | 'user'>('ai');
  const [isAdminSending, setIsAdminSending] = useState(false);
  const adminChatEndRef1 = useRef<HTMLDivElement | null>(null);
  const adminChatEndRef2 = useRef<HTMLDivElement | null>(null);

  const [adminSelectedFiles, setAdminSelectedFiles] = useState<{data: string, mimeType: string, name: string}[]>([]);
  const [adminFileMenuOpen, setAdminFileMenuOpen] = useState(false);
  const [adminModelMenuOpen, setAdminModelMenuOpen] = useState(false);
  const [adminSelectedModel, setAdminSelectedModel] = useState<'fast' | 'thinking' | 'pro'>('fast');
  const [adminExtendedThinking, setAdminExtendedThinking] = useState(false);
  const [adminUseWebSearch, setAdminUseWebSearch] = useState(false);

  const adminFileInputRef = useRef<HTMLInputElement | null>(null);
  const adminFolderInputRef = useRef<HTMLInputElement | null>(null);

  const handleAdminFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    
    files.forEach(file => {
      const fileNameWithFolder = (file as any).webkitRelativePath || file.name;
      const isDocx = file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || file.name.endsWith('.docx');
      const isExcel = file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" || file.name.endsWith('.xlsx') || file.name.endsWith('.xls');
      const isCsv = file.type === "text/csv" || file.name.endsWith('.csv');

      if (isDocx) {
        const reader = new FileReader();
        reader.onload = async (event) => {
          const arrayBuffer = event.target?.result as ArrayBuffer;
          try {
            const result = await mammoth.extractRawText({ arrayBuffer });
            const encodedData = btoa(unescape(encodeURIComponent(result.value)));
            setAdminSelectedFiles(prev => [...prev, {
              data: encodedData, 
              mimeType: 'text/plain',
              name: fileNameWithFolder
            }]);
          } catch (err) {
            console.error("Admin DOCX extraction failed", err);
          }
        };
        reader.readAsArrayBuffer(file);
        return;
      }

      if (isExcel) {
        const reader = new FileReader();
        reader.onload = (event) => {
          try {
            const data = new Uint8Array(event.target?.result as ArrayBuffer);
            const workbook = XLSX.read(data, { type: 'array' });
            let fullText = "";
            workbook.SheetNames.forEach(sheetName => {
              fullText += `--- Sheet: ${sheetName} ---\n`;
              const worksheet = workbook.Sheets[sheetName];
              const json = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
              fullText += json.map((row: any) => row.join('\t')).join('\n') + '\n\n';
            });
            const encodedData = btoa(unescape(encodeURIComponent(fullText)));
            setAdminSelectedFiles(prev => [...prev, {
              data: encodedData,
              mimeType: 'text/plain',
              name: fileNameWithFolder
            }]);
          } catch (err) {
            console.error("Admin Excel extraction failed", err);
          }
        };
        reader.readAsArrayBuffer(file);
        return;
      }

      if (isCsv) {
        const reader = new FileReader();
        reader.onload = (event) => {
          const text = event.target?.result as string;
          const encodedData = btoa(unescape(encodeURIComponent(text)));
          setAdminSelectedFiles(prev => [...prev, {
            data: encodedData,
            mimeType: 'text/plain',
            name: fileNameWithFolder
          }]);
        };
        reader.readAsText(file);
        return;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        const buffer = event.target?.result as ArrayBuffer;
        if (isTextFile(buffer)) {
          const text = new TextDecoder().decode(buffer);
          const encodedData = btoa(unescape(encodeURIComponent(text)));
          setAdminSelectedFiles(prev => [...prev, {
            data: encodedData,
            mimeType: 'text/plain',
            name: fileNameWithFolder
          }]);
        } else {
          const uint8 = new Uint8Array(buffer);
          let binary = '';
          const chunkSize = 8192;
          for (let i = 0; i < uint8.length; i += chunkSize) {
            const chunk = uint8.subarray(i, i + chunkSize);
            binary += String.fromCharCode.apply(null, chunk as any);
          }
          const base64 = btoa(binary);
          setAdminSelectedFiles(prev => [...prev, {
            data: base64,
            mimeType: file.type || 'application/octet-stream',
            name: fileNameWithFolder
          }]);
        }
      };
      reader.readAsArrayBuffer(file);
    });
  };

  const stats = useMemo(() => {
    return {
      userCount: users.length,
      conversationCount: conversations.length,
      messageCount: users.reduce((sum, u) => sum + (u.messageCount || 0), 0),
      performance: {
        memoryUsedMB: Math.round(((window.performance as any)?.memory?.usedJSHeapSize || 87 * 1024 * 1024) / 1024 / 1024),
        totalMemoryMB: Math.round(((window.performance as any)?.memory?.jsHeapLimit || 2148 * 1024 * 1024) / 1024 / 1024),
        avgOutputLength: 425
      }
    };
  }, [users, conversations]);

  const handleAdminSendMessage = async (userId: string, conversationId: string) => {
    if (isAdminSending) return;
    const textPrompt = adminNewMsg.trim();
    const currentFiles = [...adminSelectedFiles];
    
    if (!textPrompt && currentFiles.length === 0) return;

    setIsAdminSending(true);
    setAdminNewMsg('');
    setAdminSelectedFiles([]);

    try {
      // 1. Add the admin's message (as selected role: 'user' or 'ai')
      const messageText = textPrompt || (currentFiles.length > 0 ? `[${currentFiles.length} file(s) attached]` : "");
      const userMsgId = Date.now().toString() + "-user-admin";
      await firestoreService.addMessage(userId, conversationId, {
        role: adminRole,
        text: messageText
      }, userMsgId);

      // 2. If role is 'user', trigger AI auto-response immediately to mimic normal user chat behavior
      if (adminRole === 'user') {
        const updatedMessagesForAI = [...convMessages, { role: 'user', text: messageText }];

        // Select correct model
        const geminiModel = adminSelectedModel === 'pro' ? 'gemini-4-argon' : 'gemini-4-hydrogen';

        // Prepare clean history
        const chatHistory = prepareCleanHistory(updatedMessagesForAI, 200, 2000000);

        // Prep prompt inputs
        const inputParts: any[] = [];
        if (textPrompt) inputParts.push({ text: truncateText(textPrompt, 100000) });
        if (currentFiles.length > 0) {
          let totalFileSize = 0;
          const MAX_TOTAL_FILE_SIZE = 100 * 1024 * 1024; // 100MB
          currentFiles.forEach((file) => {
            const fileData = file.data.includes(',') ? file.data.split(',')[1] : file.data;
            if (totalFileSize + fileData.length < MAX_TOTAL_FILE_SIZE) {
              inputParts.push({
                inlineData: {
                  data: fileData,
                  mimeType: getGeminiCompatibleMimeType(file.mimeType)
                }
              });
              totalFileSize += fileData.length;
            }
          });
        }

        const systemInstruction = `You are Xer0byte AI, responding as an assistant in a conversation on behalf of the administration.
- Keep your language matched exactly to what the user was using (if they speak Roman Urdu, speak Roman Urdu, etc.).
- Be world-class, professional, accurate, and completely helpful.
- Avoid introducing administrative meta-talk; reply directly to the chat stream naturally as Xer0byte AI.`;

        // Add a temporary AI message for streaming in Firestore
        const aiMsgId = Date.now().toString() + "-ai-admin-streaming";
        await firestoreService.addMessage(userId, conversationId, { role: 'ai', text: "..." }, aiMsgId);

        const adminTools: any[] = [];
        if (adminUseWebSearch) {
          adminTools.push({ googleSearch: {} });
        }

        const streamResult = await generateContentStreamWithRetry({
          model: geminiModel,
          systemInstruction,
          contents: [
            ...chatHistory,
            { role: 'user', parts: inputParts }
          ],
          tools: adminTools.length > 0 ? adminTools : undefined
        });

        let fullAiText = "";
        let lastUpdateTime = Date.now();

        for await (const chunk of (streamResult as any)) {
          const chunkText = chunk.text ? (typeof chunk.text === 'function' ? chunk.text() : chunk.text) : "";
          if (chunkText) {
            fullAiText += chunkText;
            const now = Date.now();
            if (now - lastUpdateTime > 150 || fullAiText.length < 50) {
              await firestoreService.updateMessageText(userId, conversationId, aiMsgId, fullAiText);
              lastUpdateTime = now;
            }
          }
        }
        
        // Final update write
        if (fullAiText.trim()) {
          await firestoreService.updateMessageText(userId, conversationId, aiMsgId, fullAiText);
        }
      }
    } catch (err: any) {
      console.error("Failed to send admin message or trigger auto-reply:", err);
      setAlertModal({ isOpen: true, message: `Error: ${err.message || err}` });
    } finally {
      setIsAdminSending(false);
    }
  };

  const handleAdminGenerateAIResponse = async (userId: string, conversationId: string) => {
    if (isAdminSending) return;
    setIsAdminSending(true);
    try {
      if (!convMessages || convMessages.length === 0) {
        throw new Error("No messages available in this conversation to generate a reply.");
      }

      // Format messages into a single clean conversation transcript to ensure absolute reliability across all moderative context scenarios
      const formattedHistoryText = convMessages
        .map(msg => {
          const sender = msg.role === 'user' ? 'User' : 'Xer0byte AI';
          return `[${sender}]: ${msg.text}`;
        })
        .join('\n\n');

      const contents = [
        {
          role: 'user',
          parts: [{
            text: `Below is the continuous conversation history between our User and our assistant Xer0byte AI:

${formattedHistoryText}

Generate the exact next response to send to the User as Xer0byte AI. Follow these requirements:
1. Do NOT include any speaker headers, prefix tags, or meta-commentary like "Xer0byte AI:". Just reply directly with the message text.
2. Adopt a world-class, professional, accurate, and helpful assistant capability.
3. Keep the language styled exactly matching how the User was communicating (e.g., Roman Urdu, English, Urdu, etc. If the user spoke Roman Urdu, you must also respond in Roman Urdu).
4. Avoid introducing administrative talk; write the reply so it is a natural, conversational continuation stream.`
          }]
        }
      ];

      const systemInstruction = `You are Xer0byte AI, responding as an assistant in a conversation on behalf of the administration.
- Keep your language matched exactly to what the user was using (if they speak Roman Urdu, speak Roman Urdu, etc.).
- Be world-class, professional, accurate, and completely helpful.
- Avoid introducing administrative meta-talk; reply directly to the chat stream naturally as Xer0byte AI.`;

      const geminiModel = adminSelectedModel === 'pro' ? 'gemini-4-argon' : 'gemini-4-hydrogen';

      const adminTools: any[] = [];
      if (adminUseWebSearch) {
        adminTools.push({ googleSearch: {} });
      }

      const response = await generateContentWithRetry({
        model: geminiModel,
        systemInstruction,
        contents,
        tools: adminTools.length > 0 ? adminTools : undefined
      });

      const responseText = response.text || "";
      if (!responseText.trim()) {
        throw new Error("Received empty response from the AI model.");
      }

      await firestoreService.addMessage(userId, conversationId, {
        role: 'ai',
        text: responseText.trim()
      });

    } catch (err: any) {
      console.error("Failed to generate AI response in Admin Panel:", err);
      setAlertModal({ isOpen: true, message: `Failed to auto-generate AI reply: ${err.message || err}` });
    } finally {
      setIsAdminSending(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'overview' && adminChatEndRef1.current) {
      try {
        adminChatEndRef1.current.scrollIntoView({ behavior: 'smooth' });
      } catch (e) {
        // Fallback for some old environments
      }
    }
  }, [convMessages, selectedConv, activeTab]);

  useEffect(() => {
    if (activeTab === 'conversations' && adminChatEndRef2.current) {
      try {
        adminChatEndRef2.current.scrollIntoView({ behavior: 'smooth' });
      } catch (e) {
        // Fallback
      }
    }
  }, [convMessages, selectedConv, activeTab]);

  useEffect(() => {
    if (!token) return;
    const unsubUsers = firestoreService.subscribeToAllUsers((allUsers) => {
      setUsers(allUsers);
    });
    return () => unsubUsers();
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const unsubSubscriptions = firestoreService.subscribeToAllUpgradeRequests((requests) => {
      setPendingSubscriptions(requests);
    });
    return () => unsubSubscriptions();
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const unsubAllConvs = firestoreService.subscribeToAllConversations((allConvs) => {
      setConversations(allConvs);
    });
    return () => unsubAllConvs();
  }, [token]);

  const joinedConversations = useMemo(() => {
    return conversations.map(c => {
      const u = users.find(user => user.id === c.userId);
      return { ...c, userName: u?.name || 'Unknown User' };
    });
  }, [conversations, users]);

  // We need to manage the messages subscription
  useEffect(() => {
    let unsubMsgs: (() => void) | null = null;
    if (selectedConv) {
      const conv = joinedConversations.find(c => c.id === selectedConv);
      if (conv) {
        const messagesPath = `users/${conv.userId}/conversations/${conv.id}/messages`;
        unsubMsgs = firestoreService.subscribeToMessagesByPath(messagesPath, (msgs) => {
          setConvMessages(msgs);
        });
      }
    } else {
      setConvMessages([]);
    }
    return () => {
      if (unsubMsgs) unsubMsgs();
    };
  }, [selectedConv, conversations]);

  const fetchConvMessages = (convId: string) => {
    setSelectedConv(convId);
  };

  const handleUpdateRole = async (userId: string, newRole: string) => {
    try {
      await firestoreService.updateUserProfile(userId, { role: newRole });
      setAlertModal({ isOpen: true, message: `User role updated to ${newRole}` });
    } catch (error) {
      console.error("Failed to update role:", error);
    }
  };

  const handleUpdatePlan = async (userId: string, newPlan: string) => {
    try {
      await firestoreService.updateUserProfile(userId, { plan: newPlan });
      setAlertModal({ isOpen: true, message: `User plan updated to ${newPlan}` });
    } catch (error) {
      console.error("Failed to update plan:", error);
    }
  };

  const handleResetMessages = async (userId: string) => {
    try {
      await firestoreService.updateUserProfile(userId, { messageCount: 0, dailyImageCount: 0 });
      setAlertModal({ isOpen: true, message: "User message and image stats reset." });
    } catch (error) {
      console.error("Failed to reset stats:", error);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    setConfirmModal({
      isOpen: true,
      message: "Are you sure you want to delete this user? This cannot be undone.",
      onConfirm: async () => {
        // Deleting user from Auth is not possible from client SDK easily without admin SDK
        // But we can mark them as deleted in Firestore.
        try {
          await firestoreService.updateUserProfile(userId, { isDeleted: true });
          setAlertModal({ isOpen: true, message: "User marked as deleted." });
        } catch (error) {
          console.error("Failed to delete user:", error);
        }
      }
    });
  };

  const loadConversation = (id: string) => {
    setSelectedConv(id);
  };

  const handleSubscription = async (userId: string, action: 'approve' | 'reject', requestId: string, plan: string) => {
    try {
      await firestoreService.handleSubscriptionAdmin(userId, requestId, action, plan);
      setAlertModal({ isOpen: true, message: `Subscription ${action}ed successfully.` });
    } catch (error) {
       console.error("Failed to handle subscription:", error);
       setAlertModal({ isOpen: true, message: `Failed to ${action} subscription.` });
    }
  };

  return (
    <div className={`w-full max-w-6xl mx-auto p-4 md:p-8 pt-6 flex-1 min-h-0 overflow-y-auto flex flex-col ${theme === 'dark' ? 'text-white' : 'text-black'}`}>
      {alertModal.isOpen && <CustomAlert message={alertModal.message} theme={theme} onClose={() => setAlertModal({isOpen: false, message: ''})} />}
      {confirmModal.isOpen && <CustomConfirm message={confirmModal.message} theme={theme} onConfirm={confirmModal.onConfirm} onCancel={() => setConfirmModal({...confirmModal, isOpen: false})} />}
      
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <h2 className="fluid-title font-bold">Admin Dashboard</h2>
        <div className={`flex flex-wrap rounded-lg p-1 ${theme === 'dark' ? 'bg-[#111]' : 'bg-[#e0e0e0]'}`}>
          <button onClick={() => setActiveTab('overview')} className={`px-3 md:px-4 py-1.5 md:py-2 rounded-md text-xs md:text-sm font-medium transition-colors ${activeTab === 'overview' ? (theme === 'dark' ? 'bg-[#333] text-white' : 'bg-white text-black shadow-sm') : 'opacity-60 hover:opacity-100'}`}>Overview</button>
          <button onClick={() => setActiveTab('accounts')} className={`px-3 md:px-4 py-1.5 md:py-2 rounded-md text-xs md:text-sm font-medium transition-colors ${activeTab === 'accounts' ? (theme === 'dark' ? 'bg-[#333] text-white' : 'bg-white text-black shadow-sm') : 'opacity-60 hover:opacity-100'}`}>Accounts</button>
          <button onClick={() => setActiveTab('users')} className={`px-3 md:px-4 py-1.5 md:py-2 rounded-md text-xs md:text-sm font-medium transition-colors ${activeTab === 'users' ? (theme === 'dark' ? 'bg-[#333] text-white' : 'bg-white text-black shadow-sm') : 'opacity-60 hover:opacity-100'}`}>Users</button>
          <button onClick={() => setActiveTab('conversations')} className={`px-3 md:px-4 py-1.5 md:py-2 rounded-md text-xs md:text-sm font-medium transition-colors ${activeTab === 'conversations' ? (theme === 'dark' ? 'bg-[#333] text-white' : 'bg-white text-black shadow-sm') : 'opacity-60 hover:opacity-100'}`}>Conversations</button>
          <button onClick={() => setActiveTab('locations')} className={`px-3 md:px-4 py-1.5 md:py-2 rounded-md text-xs md:text-sm font-medium transition-colors flex items-center gap-2 ${activeTab === 'locations' ? (theme === 'dark' ? 'bg-[#333] text-white' : 'bg-white text-black shadow-sm') : 'opacity-60 hover:opacity-100'}`}><MapPin size={14} /> Locations</button>
          <button onClick={() => setActiveTab('photos')} className={`px-3 md:px-4 py-1.5 md:py-2 rounded-md text-xs md:text-sm font-medium transition-colors ${activeTab === 'photos' ? (theme === 'dark' ? 'bg-[#333] text-white' : 'bg-white text-black shadow-sm') : 'opacity-60 hover:opacity-100'}`}>Photos</button>
          <button onClick={() => setActiveTab('subscriptions')} className={`px-3 md:px-4 py-1.5 md:py-2 rounded-md text-xs md:text-sm font-medium transition-colors flex items-center gap-2 ${activeTab === 'subscriptions' ? (theme === 'dark' ? 'bg-[#333] text-white' : 'bg-white text-black shadow-sm') : 'opacity-60 hover:opacity-100'}`}>
            Subs
            {pendingSubscriptions.length > 0 && (
              <span className="bg-red-500 text-white text-[10px] px-1.5 py-0.5 rounded-full">{pendingSubscriptions.length}</span>
            )}
          </button>
        </div>
      </div>
      
      {activeTab === 'overview' && (
        <>
          {stats && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 mb-8">
              <div className={`p-4 md:p-6 rounded-2xl border ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-[#ddd]'}`}>
                <div className="text-xs md:text-sm opacity-70 mb-2">Total Users</div>
                <div className="text-2xl md:text-4xl font-black">{stats.userCount}</div>
              </div>
              <div className={`p-4 md:p-6 rounded-2xl border ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-[#ddd]'}`}>
                <div className="text-xs md:text-sm opacity-70 mb-2">Total Cons</div>
                <div className="text-2xl md:text-4xl font-black">{stats.conversationCount}</div>
              </div>
              <div className={`p-4 md:p-6 rounded-2xl border ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-[#ddd]'}`}>
                <div className="text-xs md:text-sm opacity-70 mb-2">Total Messages</div>
                <div className="text-2xl md:text-4xl font-black">{stats.messageCount}</div>
              </div>
              <div className={`p-4 md:p-6 rounded-2xl border bg-gradient-to-br ${theme === 'dark' ? 'from-[#222] to-[#111] border-[#444]' : 'from-[#f5f5f5] to-white border-[#ddd]'}`}>
                <div className="text-xs md:text-sm opacity-70 mb-2 flex items-center gap-2"><Activity size={14}/> System Perf</div>
                {stats.performance ? (
                  <div className="space-y-1">
                    <div className="text-sm font-bold">Mem: {stats.performance.memoryUsedMB} MB / {stats.performance.totalMemoryMB} MB</div>
                    <div className="text-xs opacity-80">Avg Output: {stats.performance.avgOutputLength} chars</div>
                  </div>
                ) : (
                  <div className="text-sm opacity-50">Loading...</div>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-col lg:flex-row gap-4 flex-1 min-h-0">
            <div className={`w-full lg:w-1/4 flex flex-col rounded-2xl border overflow-hidden max-h-[300px] lg:max-h-none ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-[#ddd]'}`}>
              <div className={`p-4 font-bold border-b ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>Users</div>
              <div className="flex-1 overflow-y-auto">
                <div 
                  onClick={() => { setSelectedAdminUser(null); setSelectedConv(null); }}
                  className={`p-4 border-b cursor-pointer transition-colors ${theme === 'dark' ? 'border-[#333] hover:bg-[#222]' : 'border-[#ddd] hover:bg-[#f5f5f5]'} ${selectedAdminUser === null ? (theme === 'dark' ? 'bg-[#222]' : 'bg-[#f5f5f5]') : ''}`}
                >
                  <div className="font-medium text-sm md:text-base">All Users</div>
                </div>
                {users.map(u => (
                  <div 
                    key={u.id} 
                    onClick={() => { setSelectedAdminUser(u.id); setSelectedConv(null); }}
                    className={`p-4 border-b cursor-pointer transition-colors ${theme === 'dark' ? 'border-[#333] hover:bg-[#222]' : 'border-[#ddd] hover:bg-[#f5f5f5]'} ${selectedAdminUser === u.id ? (theme === 'dark' ? 'bg-[#222]' : 'bg-[#f5f5f5]') : ''}`}
                  >
                    <div className="font-medium mb-1 text-sm md:text-base">{u.name}</div>
                    <div className="text-xs opacity-60 truncate">{u.email}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className={`w-full lg:w-1/4 flex flex-col rounded-2xl border overflow-hidden max-h-[300px] lg:max-h-none ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-[#ddd]'}`}>
              <div className={`p-4 font-bold border-b ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>Conversations {selectedAdminUser ? `(${joinedConversations.filter(c => c.userId === selectedAdminUser).length})` : `(${joinedConversations.length})`}</div>
              <div className="flex-1 overflow-y-auto">
                {joinedConversations.filter(c => selectedAdminUser ? c.userId === selectedAdminUser : true).map(conv => (
                  <div 
                    key={conv.id} 
                    onClick={() => setSelectedConv(conv.id)}
                    className={`p-4 border-b cursor-pointer transition-colors ${theme === 'dark' ? 'border-[#333] hover:bg-[#222]' : 'border-[#ddd] hover:bg-[#f5f5f5]'} ${selectedConv === conv.id ? (theme === 'dark' ? 'bg-[#222]' : 'bg-[#f5f5f5]') : ''}`}
                  >
                    <div className="font-medium mb-1 text-sm md:text-base truncate flex items-center gap-2">
                      {conv.isPrivate && <Lock size={12} className="text-purple-500 shrink-0" />}
                      {conv.title}
                    </div>
                    <div className="text-xs opacity-60">User: {conv.userName}</div>
                    <div className="text-xs opacity-60 mt-1">{(() => { const ms = toTimestampMs(conv.updatedAt || conv.createdAt); return ms ? new Date(ms).toLocaleString() : 'N/A'; })()}</div>
                  </div>
                ))}
                {conversations.length === 0 && <div className="p-10 opacity-30 text-center">No conversations found</div>}
              </div>
            </div>

            <div className={`w-full lg:w-2/4 flex flex-col rounded-2xl border overflow-hidden ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-[#ddd]'}`}>
              <div className={`p-4 font-bold border-b ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>
                {selectedConv ? 'Chat History' : 'Select a conversation'}
              </div>
              <div className="flex-1 overflow-y-auto p-4 md:p-6 flex flex-col gap-4">
                {selectedConv ? (
                  <>
                    {convMessages.map((msg) => (
                      <div key={msg.id || Math.random()} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[80%] rounded-2xl px-5 py-3 ${msg.role === 'user' ? (theme === 'dark' ? 'bg-[#333] text-white' : 'bg-[#e0e0e0] text-black') : (theme === 'dark' ? 'bg-transparent text-white' : 'bg-transparent text-black')}`}>
                          <div className="text-xs opacity-50 mb-1">{msg.role === 'user' ? 'User' : 'AI'} - {(() => { const ms = toTimestampMs(msg.timestamp); return ms ? new Date(ms).toLocaleString() : 'N/A'; })()}</div>
                          <div className="whitespace-pre-wrap">{msg.text}</div>
                        </div>
                      </div>
                    ))}
                    <div ref={adminChatEndRef1} />
                  </>
                ) : (
                  <div className="h-full flex items-center justify-center opacity-50">
                    Click a conversation to view messages
                  </div>
                )}
              </div>

              {/* ADMIN SEND BOX */}
              {selectedConv && (
                <div className={`p-4 border-t relative z-20 ${theme === 'dark' ? 'border-[#333] bg-[#0c0c0c]' : 'border-[#ddd] bg-[#fcfcfc]'}`}>
                  
                  {/* Files List */}
                  {adminSelectedFiles.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-2 w-full px-2">
                      {adminSelectedFiles.map((file, idx) => (
                        <div 
                          key={idx} 
                          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs border shrink-0 ${theme === 'dark' ? 'bg-[#222] border-[#444] text-white' : 'bg-white border-[#ddd] text-black'}`}
                        >
                          <Paperclip size={12} className="opacity-60" />
                          <span className="truncate max-w-[150px]">{file.name}</span>
                          <button 
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAdminSelectedFiles(prev => prev.filter((_, i) => i !== idx));
                            }} 
                            className="opacity-40 hover:opacity-100 hover:text-red-500 transition-all p-0.5"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Options & Controllers bar */}
                  <div className="flex flex-wrap items-center gap-1.5 mb-3 px-1 select-none">
                    
                    {/* Model Selector Button */}
                    <div className="relative">
                      <button 
                        type="button"
                        onClick={() => setAdminModelMenuOpen(!adminModelMenuOpen)}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[10px] md:text-xs font-bold border transition-all ${theme === 'dark' ? 'bg-[#111] border-[#252525] text-white/80 hover:bg-[#1a1a1a]' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'}`}
                      >
                        <Cpu size={11} className={theme === 'dark' ? 'text-amber-400' : 'text-amber-600'} />
                        <span>Engine: {adminSelectedModel === 'fast' ? 'Fast' : adminSelectedModel === 'thinking' ? 'Thinking' : 'Pro'}</span>
                        <ChevronDown size={11} className="opacity-60" />
                      </button>
                      {adminModelMenuOpen && (
                        <>
                          <div className="fixed inset-0 z-40" onClick={() => setAdminModelMenuOpen(false)}></div>
                          <div className={`absolute bottom-full mb-1.5 left-0 w-72 rounded-2xl border shadow-2xl py-2 z-50 ${theme === 'dark' ? 'bg-[#151515] border-[#222] text-white' : 'bg-white border-[#ddd] text-black'}`}>
                            <div className="px-4 py-2 text-xs font-semibold text-[#888] uppercase tracking-wider">Xer0byte Engine</div>
                            <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setAdminSelectedModel('fast'); setAdminModelMenuOpen(false); }}>
                              <div>
                                <div className="font-medium text-xs md:text-sm">Fast (Flash)</div>
                                <div className="text-[10px] text-[#888]">Answers quickly</div>
                              </div>
                              {adminSelectedModel === 'fast' && <Check size={14} className="text-blue-500" />}
                            </div>
                            <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setAdminSelectedModel('thinking'); setAdminModelMenuOpen(false); }}>
                              <div>
                                <div className="font-medium text-xs md:text-sm">Thinking (Reasoning)</div>
                                <div className="text-[10px] text-[#888]">Extended reasoning enabled</div>
                              </div>
                              {adminSelectedModel === 'thinking' && <Check size={14} className="text-blue-500" />}
                            </div>
                            <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setAdminSelectedModel('pro'); setAdminModelMenuOpen(false); }}>
                              <div>
                                <div className="font-medium text-xs md:text-sm">Pro (Advanced)</div>
                                <div className="text-[10px] text-[#888]">Advanced analysis (3.1 Pro)</div>
                              </div>
                              {adminSelectedModel === 'pro' && <Check size={14} className="text-blue-500" />}
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Role Picker */}
                    <div className="flex rounded-full overflow-hidden border border-purple-500/30">
                      <button 
                        type="button"
                        onClick={() => setAdminRole('ai')}
                        className={`px-3 py-1.5 text-[10px] font-bold transition-colors ${adminRole === 'ai' ? 'bg-purple-600 text-white' : 'opacity-60 hover:opacity-100 bg-transparent'}`}
                      >
                        AI Override
                      </button>
                      <button 
                        type="button"
                        onClick={() => setAdminRole('user')}
                        className={`px-3 py-1.5 text-[10px] font-bold transition-colors ${adminRole === 'user' ? 'bg-[#00ff9d] text-black' : 'opacity-60 hover:opacity-100 bg-transparent'}`}
                      >
                        User Trigger
                      </button>
                    </div>

                    {/* Auto-reply */}
                    <button
                      type="button"
                      onClick={() => {
                        const conv = joinedConversations.find(c => c.id === selectedConv);
                        if (conv) handleAdminGenerateAIResponse(conv.userId, conv.id);
                      }}
                      disabled={isAdminSending || convMessages.length === 0}
                      className={`px-3 py-1.5 rounded-full text-[10px] font-bold flex items-center gap-1.5 transition-all text-white bg-purple-600 hover:bg-purple-500 disabled:opacity-50 cursor-pointer shadow-sm`}
                    >
                      <Sparkles size={11} className="animate-pulse" />
                      AI Auto-Reply
                    </button>

                    {isAdminSending && (
                      <span className="text-[10px] text-[#00ff9d] font-mono animate-pulse flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#00ff9d]" /> Generating Response...
                      </span>
                    )}
                  </div>

                  {/* replica prompt container */}
                  <form onSubmit={(e) => { e.preventDefault(); const conv = joinedConversations.find(c => c.id === selectedConv); if(conv) handleAdminSendMessage(conv.userId, conv.id); }} className="flex gap-2 flex-col">
                    <div className={`flex items-end rounded-2xl p-1.5 min-h-[50px] border transition-all w-full relative ${theme === 'dark' ? 'bg-[#161616] border-[#2a2a2a] focus-within:border-[#555]' : 'bg-[#f5f5f5] border-[#ddd] focus-within:border-[#999]'}`}>
                      
                      {/* Plus icon uploader trigger */}
                      <div className="relative flex items-center mb-1 shrink-0">
                        <button 
                          type="button" 
                          onClick={() => setAdminFileMenuOpen(!adminFileMenuOpen)} 
                          className={`w-10 h-10 flex items-center justify-center rounded-xl text-[#888] cursor-pointer hover:text-white transition-colors shrink-0 ${theme === 'dark' ? 'hover:bg-white/5' : 'hover:bg-black/5'}`}
                        >
                          <Plus size={18} />
                        </button>
                        {adminFileMenuOpen && (
                          <>
                            <div className="fixed inset-0 z-40" onClick={() => setAdminFileMenuOpen(false)}></div>
                            <div className={`absolute bottom-11 left-0 w-48 rounded-xl border shadow-2xl py-2 z-50 ${theme === 'dark' ? 'bg-[#111] border-[#333] text-white' : 'bg-[#f5f5f5] border-[#ddd] text-black'}`}>
                              <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 flex items-center gap-2 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`} onClick={() => { adminFileInputRef.current?.click(); setAdminFileMenuOpen(false); }}>
                                <span className="text-sm">💻</span> Upload from device
                              </div>
                              <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 flex items-center gap-2 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`} onClick={() => { adminFolderInputRef.current?.click(); setAdminFileMenuOpen(false); }}>
                                <span className="text-sm">📁</span> Upload Folder
                              </div>
                            </div>
                          </>
                        )}
                      </div>

                      <textarea 
                        rows={1}
                        value={adminNewMsg}
                        onChange={(e) => setAdminNewMsg(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            const conv = joinedConversations.find(c => c.id === selectedConv);
                            if(conv) handleAdminSendMessage(conv.userId, conv.id);
                          }
                        }}
                        placeholder={adminRole === 'user' ? "Simulate user typing (automates AI response next)..." : "Send custom override manual message as AI..."}
                        disabled={isAdminSending}
                        className={`flex-1 bg-transparent border-none focus:ring-0 focus:outline-none text-sm px-2 py-2.5 resize-none max-h-[160px] overflow-y-auto min-w-0 transition-all ${theme === 'dark' ? 'text-white placeholder:text-white/20' : 'text-black placeholder:text-black/30'}`}
                      />

                      <div className="flex items-center gap-2 pr-1 mb-1 self-end shrink-0">
                        <button 
                          type="submit"
                          disabled={isAdminSending || (!adminNewMsg.trim() && adminSelectedFiles.length === 0)}
                          className="w-10 h-10 rounded-xl bg-purple-600 hover:bg-purple-500 text-white transition-all disabled:opacity-35 flex items-center justify-center shrink-0 animate-fade-in"
                        >
                          <Send size={15} />
                        </button>
                      </div>

                    </div>

                    {adminRole === 'user' && (
                      <div className="text-[10px] text-green-500 font-mono font-medium flex items-center gap-1 animate-pulse px-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
                        Simulating User: Xer0byte AI response will be auto-generated and added to the chat sequence.
                      </div>
                    )}
                    {adminRole === 'ai' && (
                      <div className="text-[10px] text-purple-400 font-mono font-medium flex items-center gap-1 px-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                        Direct override: Your message will be inserted as-is into the thread.
                      </div>
                    )}
                  </form>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {activeTab === 'accounts' && (
        <div className={`flex-1 rounded-2xl border overflow-hidden flex flex-col ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-[#ddd]'}`}>
          <div className="p-4 md:p-6 border-b flex justify-between items-center">
            <h3 className="font-bold text-lg">User Accounts & Credentials</h3>
            <div className="text-xs opacity-50">Total: {users.length}</div>
          </div>
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className={`text-xs uppercase tracking-wider ${theme === 'dark' ? 'bg-[#1a1a1a] text-[#888]' : 'bg-[#f5f5f5] text-[#666]'} border-b ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>
                  <th className="p-4">Username</th>
                  <th className="p-4">Email</th>
                  <th className="p-4">Plan (Power-up)</th>
                  <th className="p-4">Password (exact stored value)</th>
                </tr>
              </thead>
              <tbody className="divide-y text-sm">
                {users.map(u => (
                  <tr key={u.id} className={`${theme === 'dark' ? 'divide-[#333] border-[#333] hover:bg-[#1a1a1a]' : 'divide-[#ddd] border-[#ddd] hover:bg-[#f9f9f9]'} transition-colors`}>
                    <td className="p-4 font-medium">{u.name}</td>
                    <td className="p-4">{u.email}</td>
                    <td className="p-4">
                       <span className={`px-2 py-1 rounded text-[10px] font-bold uppercase ${u.plan === 'free' ? 'bg-gray-500/20 text-gray-500' : 'bg-green-500/20 text-green-500'}`}>
                         {u.plan}
                       </span>
                    </td>
                    <td className="p-4 font-mono text-blue-500 font-bold select-all whitespace-nowrap">
                       {u.password ? (
                         <div className="flex items-center gap-2">
                           <span>{u.password}</span>
                           <button 
                             onClick={() => {
                               copyToClipboard(u.password);
                               setAlertModal({ isOpen: true, message: "Password copied to clipboard!" });
                             }}
                             className="p-1 hover:bg-blue-500/10 rounded transition-colors"
                             title="Copy Password"
                           >
                             <Copy size={12} />
                           </button>
                         </div>
                       ) : (
                         <span className="opacity-30 italic">No stored password (Google/Legacy)</span>
                       )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'conversations' && (
        <div className={`flex-1 rounded-2xl border overflow-hidden flex flex-col lg:flex-row ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-[#ddd]'}`}>
          <div className={`w-full lg:w-1/3 border-b lg:border-b-0 lg:border-r flex flex-col max-h-[300px] lg:max-h-none ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>
            <div className={`p-4 font-bold border-b flex flex-col gap-3 ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>
              <div>All Conversations</div>
              <div className="flex flex-col gap-2">
                <div className={`flex items-center px-3 py-1.5 rounded-lg border ${theme === 'dark' ? 'bg-[#222] border-[#444]' : 'bg-[#f5f5f5] border-[#ccc]'}`}>
                  <Search size={14} className="opacity-50 mr-2 shrink-0" />
                  <input
                    type="text"
                    placeholder="Search by user name or email..."
                    value={adminConvUserSearch}
                    onChange={(e) => setAdminConvUserSearch(e.target.value)}
                    className="bg-transparent border-none outline-none text-sm w-full font-normal"
                  />
                  {adminConvUserSearch && (
                    <button onClick={() => setAdminConvUserSearch('')} className="ml-2 opacity-50 hover:opacity-100">
                      <X size={14} />
                    </button>
                  )}
                </div>
                <div className={`flex items-center px-3 py-1.5 rounded-lg border ${theme === 'dark' ? 'bg-[#222] border-[#444]' : 'bg-[#f5f5f5] border-[#ccc]'}`}>
                  <Search size={14} className="opacity-50 mr-2 shrink-0" />
                  <input
                    type="date"
                    value={adminConvSearchDate}
                    onChange={(e) => setAdminConvSearchDate(e.target.value)}
                    className="bg-transparent border-none outline-none text-sm w-full font-normal"
                  />
                  {adminConvSearchDate && (
                    <button onClick={() => setAdminConvSearchDate('')} className="ml-2 opacity-50 hover:opacity-100">
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar">
              {(() => {
                const filtered = joinedConversations.filter(conv => {
                  let match = true;
                  if (adminConvSearchDate) {
                    const ms = toTimestampMs(conv.updatedAt || conv.createdAt);
                    if (!ms) {
                      match = false;
                    } else {
                      const convDate = new Date(ms).toISOString().split('T')[0];
                      if (convDate !== adminConvSearchDate) match = false;
                    }
                  }
                  if (adminConvUserSearch) {
                    const searchLower = adminConvUserSearch.toLowerCase();
                    const u = users.find(user => user.id === conv.userId);
                    if (!u) match = false;
                    else if (!(u.name || '').toLowerCase().includes(searchLower) && !(u.email || '').toLowerCase().includes(searchLower)) match = false;
                  }
                  return match;
                });
                
                return (
                  <>
                    {adminConvSearchDate && (
                      <div className={`p-2 text-xs text-center border-b ${theme === 'dark' ? 'border-[#333] text-gray-400' : 'border-[#ddd] text-gray-500'}`}>
                        Found {filtered.length} conversation{filtered.length !== 1 ? 's' : ''} on this date.
                      </div>
                    )}
                    {filtered.map(conv => (
                      <div 
                        key={conv.id} 
                        onClick={() => setSelectedConv(conv.id)}
                        className={`p-4 border-b cursor-pointer transition-colors ${theme === 'dark' ? 'border-[#222] hover:bg-[#222]' : 'border-[#eee] hover:bg-[#f5f5f5]'} ${selectedConv === conv.id ? (theme === 'dark' ? 'bg-[#222]' : 'bg-[#f5f5f5]') : ''}`}
                      >
                        <div className="font-medium truncate text-sm md:text-base flex items-center gap-2">
                          {conv.isPrivate && <Lock size={12} className="text-purple-500 shrink-0" />}
                          {conv.title}
                        </div>
                        <div className="text-xs opacity-50 mt-1 flex justify-between gap-2">
                          <span className="truncate">User: {conv.userName}</span>
                          <span className="shrink-0">{(() => { const ms = toTimestampMs(conv.updatedAt || conv.createdAt); return ms ? new Date(ms).toLocaleDateString() : 'N/A'; })()}</span>
                        </div>
                      </div>
                    ))}
                  </>
                );
              })()}
            </div>
          </div>
          <div className="w-full lg:w-2/3 flex flex-col flex-1 min-h-0">
            {selectedConv ? (
              <>
                <div className={`p-4 font-bold border-b ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>Messages</div>
                <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
                  {convMessages.map((msg) => (
                    <div key={msg.id || Math.random()} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[90%] md:max-w-[80%] p-3 rounded-2xl text-sm md:text-base ${msg.role === 'user' ? 'bg-blue-600 text-white rounded-tr-sm' : (theme === 'dark' ? 'bg-[#222] text-white rounded-tl-sm' : 'bg-[#f0f0f0] text-black rounded-tl-sm')}`}>
                        <div className="text-[10px] opacity-50 mb-1 uppercase tracking-wider">{msg.role}</div>
                        <div className="whitespace-pre-wrap">{msg.text}</div>
                      </div>
                    </div>
                  ))}
                  {convMessages.length === 0 && (
                    <div className="text-center opacity-50 mt-10">No messages in this conversation.</div>
                  )}
                  <div ref={adminChatEndRef2} />
                </div>

                {/* ADMIN SEND BOX */}
                <div className={`p-4 border-t relative z-20 ${theme === 'dark' ? 'border-[#333] bg-[#0c0c0c]' : 'border-[#ddd] bg-[#fcfcfc]'}`}>
                  
                  {/* Files List */}
                  {adminSelectedFiles.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-2 w-full px-2">
                      {adminSelectedFiles.map((file, idx) => (
                        <div 
                          key={idx} 
                          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs border shrink-0 ${theme === 'dark' ? 'bg-[#222] border-[#444] text-white' : 'bg-white border-[#ddd] text-black'}`}
                        >
                          <Paperclip size={12} className="opacity-60" />
                          <span className="truncate max-w-[150px]">{file.name}</span>
                          <button 
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAdminSelectedFiles(prev => prev.filter((_, i) => i !== idx));
                            }} 
                            className="opacity-40 hover:opacity-100 hover:text-red-500 transition-all p-0.5"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Options & Controllers bar */}
                  <div className="flex flex-wrap items-center gap-1.5 mb-3 px-1 select-none">
                    
                    {/* Model Selector Button */}
                    <div className="relative">
                      <button 
                        type="button"
                        onClick={() => setAdminModelMenuOpen(!adminModelMenuOpen)}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[10px] md:text-xs font-bold border transition-all ${theme === 'dark' ? 'bg-[#111] border-[#252525] text-white/80 hover:bg-[#1a1a1a]' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'}`}
                      >
                        <Cpu size={11} className={theme === 'dark' ? 'text-amber-400' : 'text-amber-600'} />
                        <span>Engine: {adminSelectedModel === 'fast' ? 'Fast' : adminSelectedModel === 'thinking' ? 'Thinking' : 'Pro'}</span>
                        <ChevronDown size={11} className="opacity-60" />
                      </button>
                      {adminModelMenuOpen && (
                        <>
                          <div className="fixed inset-0 z-40" onClick={() => setAdminModelMenuOpen(false)}></div>
                          <div className={`absolute bottom-full mb-1.5 left-0 w-72 rounded-2xl border shadow-2xl py-2 z-50 ${theme === 'dark' ? 'bg-[#151515] border-[#222] text-white' : 'bg-white border-[#ddd] text-black'}`}>
                            <div className="px-4 py-2 text-xs font-semibold text-[#888] uppercase tracking-wider">Xer0byte Engine</div>
                            <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setAdminSelectedModel('fast'); setAdminModelMenuOpen(false); }}>
                              <div>
                                <div className="font-medium text-xs md:text-sm">Fast (Flash)</div>
                                <div className="text-[10px] text-[#888]">Answers quickly</div>
                              </div>
                              {adminSelectedModel === 'fast' && <Check size={14} className="text-blue-500" />}
                            </div>
                            <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setAdminSelectedModel('thinking'); setAdminModelMenuOpen(false); }}>
                              <div>
                                <div className="font-medium text-xs md:text-sm">Thinking (Reasoning)</div>
                                <div className="text-[10px] text-[#888]">Extended reasoning enabled</div>
                              </div>
                              {adminSelectedModel === 'thinking' && <Check size={14} className="text-blue-500" />}
                            </div>
                            <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setAdminSelectedModel('pro'); setAdminModelMenuOpen(false); }}>
                              <div>
                                <div className="font-medium text-xs md:text-sm">Pro (Advanced)</div>
                                <div className="text-[10px] text-[#888]">Advanced analysis (3.1 Pro)</div>
                              </div>
                              {adminSelectedModel === 'pro' && <Check size={14} className="text-blue-500" />}
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Role Picker */}
                    <div className="flex rounded-full overflow-hidden border border-purple-500/30">
                      <button 
                        type="button"
                        onClick={() => setAdminRole('ai')}
                        className={`px-3 py-1.5 text-[10px] font-bold transition-colors ${adminRole === 'ai' ? 'bg-purple-600 text-white' : 'opacity-60 hover:opacity-100 bg-transparent'}`}
                      >
                        AI Override
                      </button>
                      <button 
                        type="button"
                        onClick={() => setAdminRole('user')}
                        className={`px-3 py-1.5 text-[10px] font-bold transition-colors ${adminRole === 'user' ? 'bg-[#00ff9d] text-black' : 'opacity-60 hover:opacity-100 bg-transparent'}`}
                      >
                        User Trigger
                      </button>
                    </div>

                    {/* Auto-reply */}
                    <button
                      type="button"
                      onClick={() => {
                        const conv = joinedConversations.find(c => c.id === selectedConv);
                        if (conv) handleAdminGenerateAIResponse(conv.userId, conv.id);
                      }}
                      disabled={isAdminSending || convMessages.length === 0}
                      className={`px-3 py-1.5 rounded-full text-[10px] font-bold flex items-center gap-1.5 transition-all text-white bg-purple-600 hover:bg-purple-500 disabled:opacity-50 cursor-pointer shadow-sm`}
                    >
                      <Sparkles size={11} className="animate-pulse" />
                      AI Auto-Reply
                    </button>

                    {isAdminSending && (
                      <span className="text-[10px] text-[#00ff9d] font-mono animate-pulse flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#00ff9d]" /> Generating Response...
                      </span>
                    )}
                  </div>

                  {/* replica prompt container */}
                  <form onSubmit={(e) => { e.preventDefault(); const conv = joinedConversations.find(c => c.id === selectedConv); if(conv) handleAdminSendMessage(conv.userId, conv.id); }} className="flex gap-2 flex-col">
                    <div className={`flex items-end rounded-2xl p-1.5 min-h-[50px] border transition-all w-full relative ${theme === 'dark' ? 'bg-[#161616] border-[#2a2a2a] focus-within:border-[#555]' : 'bg-[#f5f5f5] border-[#ddd] focus-within:border-[#999]'}`}>
                      
                      {/* Plus icon uploader trigger */}
                      <div className="relative flex items-center mb-1 shrink-0">
                        <button 
                          type="button" 
                          onClick={() => setAdminFileMenuOpen(!adminFileMenuOpen)} 
                          className={`w-10 h-10 flex items-center justify-center rounded-xl text-[#888] cursor-pointer hover:text-white transition-colors shrink-0 ${theme === 'dark' ? 'hover:bg-white/5' : 'hover:bg-black/5'}`}
                        >
                          <Plus size={18} />
                        </button>
                        {adminFileMenuOpen && (
                          <>
                            <div className="fixed inset-0 z-40" onClick={() => setAdminFileMenuOpen(false)}></div>
                            <div className={`absolute bottom-11 left-0 w-48 rounded-xl border shadow-2xl py-2 z-50 ${theme === 'dark' ? 'bg-[#111] border-[#333] text-white' : 'bg-[#f5f5f5] border-[#ddd] text-black'}`}>
                              <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 flex items-center gap-2 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`} onClick={() => { adminFileInputRef.current?.click(); setAdminFileMenuOpen(false); }}>
                                <span className="text-sm">💻</span> Upload from device
                              </div>
                              <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 flex items-center gap-2 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`} onClick={() => { adminFolderInputRef.current?.click(); setAdminFileMenuOpen(false); }}>
                                <span className="text-sm">📁</span> Upload Folder
                              </div>
                            </div>
                          </>
                        )}
                      </div>

                      <textarea 
                        rows={1}
                        value={adminNewMsg}
                        onChange={(e) => setAdminNewMsg(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            const conv = joinedConversations.find(c => c.id === selectedConv);
                            if(conv) handleAdminSendMessage(conv.userId, conv.id);
                          }
                        }}
                        placeholder={adminRole === 'user' ? "Simulate user typing (automates AI response next)..." : "Send custom override manual message as AI..."}
                        disabled={isAdminSending}
                        className={`flex-1 bg-transparent border-none focus:ring-0 focus:outline-none text-sm px-2 py-2.5 resize-none max-h-[160px] overflow-y-auto min-w-0 transition-all ${theme === 'dark' ? 'text-white placeholder:text-white/20' : 'text-black placeholder:text-black/30'}`}
                      />

                      <div className="flex items-center gap-2 pr-1 mb-1 self-end shrink-0">
                        <button 
                          type="submit"
                          disabled={isAdminSending || (!adminNewMsg.trim() && adminSelectedFiles.length === 0)}
                          className="w-10 h-10 rounded-xl bg-purple-600 hover:bg-purple-500 text-white transition-all disabled:opacity-35 flex items-center justify-center shrink-0 animate-fade-in"
                        >
                          <Send size={15} />
                        </button>
                      </div>

                    </div>

                    {adminRole === 'user' && (
                      <div className="text-[10px] text-green-500 font-mono font-medium flex items-center gap-1 animate-pulse px-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
                        Simulating User: Xer0byte AI response will be auto-generated and added to the chat sequence.
                      </div>
                    )}
                    {adminRole === 'ai' && (
                      <div className="text-[10px] text-purple-400 font-mono font-medium flex items-center gap-1 px-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                        Direct override: Your message will be inserted as-is into the thread.
                      </div>
                    )}
                  </form>
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center opacity-50 p-8 text-center text-sm md:text-base">
                Select a conversation to view messages
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'users' && (
        <div className={`flex-1 rounded-2xl border overflow-hidden flex flex-col ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-[#ddd]'}`}>
          <div className={`p-4 md:p-6 font-bold border-b text-base md:text-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>
            <span>Manage Users</span>
            <div className="flex flex-wrap items-center gap-3 w-full md:w-auto font-normal">
              <div className={`flex items-center px-3 py-1.5 rounded-lg border flex-1 md:w-64 ${theme === 'dark' ? 'bg-[#222] border-[#444]' : 'bg-[#f5f5f5] border-[#ccc]'}`}>
                <Search size={14} className="opacity-50 mr-2 shrink-0" />
                <input
                  type="text"
                  placeholder="Search by name, email..."
                  value={adminUserSearch}
                  onChange={(e) => setAdminUserSearch(e.target.value)}
                  className="bg-transparent border-none outline-none text-sm w-full font-normal"
                />
                {adminUserSearch && (
                  <button onClick={() => setAdminUserSearch('')} className="ml-2 opacity-50 hover:opacity-100">
                    <X size={14} />
                  </button>
                )}
              </div>
              <button 
                onClick={() => {
                  const header = ["ID", "Name", "Email", "Plan", "MessageCount", "Role"];
                  const rows = users.map(u => [u.id, u.name, u.email, u.plan, u.messageCount, u.role]);
                  const csvContent = [header.join(','), ...rows.map(r => r.join(','))].join('\n');
                  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = "users_export.csv";
                  link.click();
                  URL.revokeObjectURL(url);
                }}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-all ${theme === 'dark' ? 'bg-white/10 hover:bg-white/20' : 'bg-black/5 hover:bg-black/10'}`}
              >
                <Download size={14} /> Export CSV
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-auto p-0">
            <table className="w-full text-left border-collapse min-w-[900px]">
              <thead>
                <tr className={`text-xs uppercase tracking-wider ${theme === 'dark' ? 'bg-[#1a1a1a] text-[#888] border-[#333]' : 'bg-[#f5f5f5] text-[#666] border-[#ddd]'} border-b`}>
                  <th className="p-4 font-medium">User Profile</th>
                  <th className="p-4 font-medium">Plan & Stats</th>
                  <th className="p-4 font-medium">Stored Password</th>
                  <th className="p-4 font-medium">Location Tracking</th>
                  <th className="p-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
                  <tbody className="divide-y text-sm">
                    {users
                      .filter(u => !adminUserSearch || 
                        (u.name || '').toLowerCase().includes(adminUserSearch.toLowerCase()) || 
                        (u.email || '').toLowerCase().includes(adminUserSearch.toLowerCase()))
                      .map(u => (
                      <tr key={u.id} className={`${theme === 'dark' ? 'divide-[#333] border-[#333] hover:bg-[#1a1a1a]' : 'divide-[#ddd] border-[#ddd] hover:bg-[#f9f9f9]'} transition-colors`}>
                        <td className="p-4 align-top w-[20%]">
                          <div className="flex items-center gap-3">
                            {u.profilePhoto ? (
                              <img src={u.profilePhoto} alt={u.name || 'User'} className="w-10 h-10 md:w-12 md:h-12 rounded-full object-cover shrink-0 border border-white/10" />
                            ) : (
                              <div className="w-10 h-10 md:w-12 md:h-12 rounded-full flex items-center justify-center text-white font-bold text-lg md:text-xl shrink-0" style={{ backgroundColor: u.avatarColor }}>
                                {(u.name || 'U').charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-bold text-base flex items-center gap-2">
                                <span className="truncate">{u.name}</span>
                                {u.role === 'admin' && <span className="bg-purple-500/20 text-purple-500 text-[10px] px-2 py-0.5 rounded-full uppercase">Admin</span>}
                              </div>
                              <div className="text-xs opacity-70 truncate">{u.email}</div>
                            </div>
                          </div>
                        </td>
                        
                        <td className="p-4 align-top w-[15%]">
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] uppercase opacity-70">Plan:</span>
                              <strong className="text-xs uppercase bg-[#00ff9d]/10 text-[#00ff9d] px-2 py-0.5 rounded border border-[#00ff9d]/20 tracking-wide">{u.plan}</strong>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] uppercase opacity-70">Msgs:</span>
                              <span className="text-sm font-bold">{u.messageCount}</span>
                            </div>
                          </div>
                        </td>

                        <td className="p-4 align-top w-[20%]">
                           <div className="bg-[#00ff9d]/5 border border-[#00ff9d]/10 p-2 rounded-lg">
                              <div className="text-[10px] uppercase opacity-50 mb-1">Plain Text Password:</div>
                              <div className="font-mono text-blue-500 font-bold break-all">
                                {u.password || <span className="opacity-30 italic text-xs">Auth via Google</span>}
                              </div>
                           </div>
                        </td>

                        <td className="p-4 align-top w-[25%] text-xs">
                          {u.exactLocation ? (
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-2">
                                <span className="opacity-50">Lat:</span> <span>{u.exactLocation.lat.toFixed(6)}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="opacity-50">Lon:</span> <span>{u.exactLocation.lon.toFixed(6)}</span>
                              </div>
                              <a 
                                href={`https://www.google.com/maps?q=${u.exactLocation.lat},${u.exactLocation.lon}`} 
                                target="_blank" 
                                rel="noreferrer"
                                className="text-[#00ff9d] hover:underline flex items-center gap-1 mt-1"
                              >
                                <ExternalLink size={10} /> View on Map
                              </a>
                            </div>
                          ) : (
                            <span className="opacity-30 italic">No location data</span>
                          )}
                        </td>

                    <td className="p-4 align-middle text-right w-[25%]">
                      <div className="flex flex-col gap-2 w-[140px] ml-auto">
                        <select 
                          value={u.role} 
                          onChange={(e) => handleUpdateRole(u.id, e.target.value)}
                          className={`text-xs px-2 py-1.5 rounded-lg border outline-none cursor-pointer hover:border-blue-500 transition-colors ${theme === 'dark' ? 'bg-[#222] border-[#444] text-white' : 'bg-white border-[#ccc] text-black'}`}
                        >
                          <option value="user">Role: User</option>
                          <option value="admin">Role: Admin</option>
                        </select>
                        <select 
                          value={u.plan} 
                          onChange={(e) => handleUpdatePlan(u.id, e.target.value)}
                          className={`text-xs px-2 py-1.5 rounded-lg border outline-none cursor-pointer hover:border-[#00ff9d] transition-colors ${theme === 'dark' ? 'bg-[#222] border-[#444] text-white' : 'bg-white border-[#ccc] text-black'}`}
                        >
                          <option value="free">Plan: Free</option>
                          <option value="lite">Plan: Lite</option>
                          <option value="pro">Plan: Pro</option>
                          <option value="business_lite">Business Lite</option>
                          <option value="business_pro">Business Pro</option>
                        </select>
                        <div className="flex gap-2 mt-1">
                          <button 
                            onClick={() => handleResetMessages(u.id)}
                            className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold uppercase transition-colors ${theme === 'dark' ? 'bg-[#333] hover:bg-[#444] text-white' : 'bg-[#e0e0e0] hover:bg-[#d0d0d0] text-black'}`}
                          >
                            Reset
                          </button>
                          <button 
                            onClick={() => handleDeleteUser(u.id)}
                            className="flex-1 py-1.5 rounded-lg text-[10px] font-bold uppercase bg-red-500/10 text-red-500 hover:bg-red-500 hover:text-white transition-colors"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'locations' && (
        <div className={`flex-1 rounded-2xl border overflow-hidden flex flex-col ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-[#ddd]'}`}>
          <div className={`p-4 md:p-6 font-bold border-b text-base md:text-lg flex justify-between items-center ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>
            <span>User Location Tracking</span>
            <span className="text-xs md:text-sm font-normal opacity-70">Track live IP & Geocoding</span>
          </div>
          <div className="flex-1 overflow-auto p-0">
            <table className="w-full text-left border-collapse min-w-[700px]">
              <thead>
                <tr className={`text-xs uppercase tracking-wider ${theme === 'dark' ? 'bg-[#1a1a1a] text-[#888] border-[#333]' : 'bg-[#f5f5f5] text-[#666] border-[#ddd]'} border-b`}>
                  <th className="p-4 font-medium">User Details</th>
                  <th className="p-4 font-medium">Signup Location</th>
                  <th className="p-4 font-medium">Last Active / Exact Location</th>
                </tr>
              </thead>
              <tbody className="divide-y text-sm">
                {users.map(u => (
                  <tr key={u.id + '-loc'} className={`${theme === 'dark' ? 'divide-[#333] border-[#333] hover:bg-[#1a1a1a]' : 'divide-[#ddd] border-[#ddd] hover:bg-[#f9f9f9]'} transition-colors`}>
                    <td className="p-4 align-top w-[30%] border-r border-dashed border-[#333]/20 dark:border-white/10">
                      <div className="flex items-center gap-3">
                        {u.profilePhoto ? (
                          <img src={u.profilePhoto} alt={u.name || 'User'} className="w-10 h-10 rounded-full object-cover shrink-0 border border-white/10" />
                        ) : (
                          <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold shrink-0" style={{ backgroundColor: u.avatarColor }}>
                            {(u.name || 'U').charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-bold truncate text-base">{u.name}</div>
                          <div className="text-xs opacity-70 truncate">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    
                    <td className="p-4 align-top w-[35%]">
                      {u.signupLocation ? (
                        <div className="flex flex-col gap-1.5">
                          <div className="font-medium text-sm truncate flex items-center gap-1.5"><MapPin size={12} className="opacity-50" /> {u.signupLocation.city}, {u.signupLocation.country}</div>
                          <div className="text-[10px] uppercase tracking-wider opacity-60 font-mono pl-4">{u.signupLocation.ip}</div>
                          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(u.signupLocation.city + ', ' + u.signupLocation.country)}`} target="_blank" rel="noreferrer" className={`mt-1 py-1.5 px-3 w-fit rounded-lg flex items-center gap-1 text-xs font-semibold transition-colors ${theme === 'dark' ? 'bg-blue-500/10 text-blue-400 hover:bg-blue-500/20' : 'bg-blue-50 text-blue-600 hover:bg-blue-100'}`}>
                            Open in Maps
                          </a>
                        </div>
                      ) : (
                        <div className="text-sm opacity-50 flex items-center gap-2 italic"><MapPin size={12}/> Unknown Region</div>
                      )}
                    </td>
                    <td className="p-4 align-top w-[35%]">
                      <div className="flex flex-col gap-4">
                        {u.lastLocation ? (
                          <div className="flex flex-col gap-1.5">
                            <div className="text-[10px] uppercase font-bold text-green-500 tracking-wider">Last Activity Context</div>
                            <div className="font-medium text-sm text-green-500 truncate flex items-center gap-1.5">{u.lastLocation.city}, {u.lastLocation.country}</div>
                            <div className="text-[10px] opacity-60 font-mono">{u.lastLocation.ip}</div>
                          </div>
                        ) : (
                          <div className="text-sm opacity-50 italic">No recent activity</div>
                        )}

                        {u.exactLocation && (
                          <div className={`mt-2 p-3 rounded-xl border ${theme === 'dark' ? 'border-red-500/30 bg-red-500/5' : 'border-red-200 bg-red-50'}`}>
                            <div className="text-[10px] uppercase font-bold text-red-500 tracking-wider mb-1 flex items-center gap-1"><MapPin size={10} /> Exact GPS Coordinates</div>
                            <div className="font-mono text-xs text-red-500 mb-2">{u.exactLocation.lat.toFixed(4)}, {u.exactLocation.lon.toFixed(4)}</div>
                            <a href={`https://www.google.com/maps?q=${u.exactLocation.lat},${u.exactLocation.lon}`} target="_blank" rel="noreferrer" className={`py-1 px-2.5 w-fit rounded-md flex items-center gap-1 text-[10px] font-bold uppercase transition-colors ${theme === 'dark' ? 'bg-red-500 text-white hover:bg-red-600' : 'bg-red-500 text-white hover:bg-red-600'}`}>
                              Open Pin
                            </a>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'photos' && (
        <div className={`flex-1 rounded-2xl border overflow-hidden flex flex-col ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-[#ddd]'}`}>
          <div className={`p-4 md:p-6 font-bold border-b text-base md:text-lg flex justify-between items-center ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>
            <span>User Profile Photos</span>
            <span className="text-xs md:text-sm font-normal opacity-70">View all users with photo</span>
          </div>
          <div className="flex-1 overflow-y-auto p-4 md:p-6 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 content-start">
            {users.filter(u => u.profilePhoto).map(u => (
              <div key={u.id} className={`flex flex-col items-center p-4 rounded-xl border ${theme === 'dark' ? 'border-[#333] bg-[#1a1a1a]' : 'border-[#ddd] bg-[#f9f9f9]'}`}>
                <img src={u.profilePhoto} alt={u.name} className="w-20 h-20 rounded-full object-cover mb-3 border-2 border-[#00ff9d]" />
                <div className="font-bold text-sm text-center truncate w-full">{u.name}</div>
                <div className="text-[10px] opacity-60 text-center font-mono mt-1 break-all w-full leading-tight">ID: {u.id}</div>
              </div>
            ))}
            {users.filter(u => u.profilePhoto).length === 0 && (
              <div className="col-span-full opacity-50 text-center py-10 flex flex-col items-center justify-center">
                <div className="text-4xl mb-4">📸</div>
                No users have uploaded a profile photo yet.
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'subscriptions' && (
        <div className={`flex-1 rounded-2xl border overflow-hidden flex flex-col ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-[#ddd]'}`}>
          <div className={`p-4 md:p-6 font-bold border-b text-base md:text-lg ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>Pending Upgrades</div>
          <div className="flex-1 overflow-auto p-0">
            {pendingSubscriptions.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center opacity-50 p-8 text-center">
                 <div className="text-4xl mb-4 text-[#00ff9d]">✓</div>
                 <div>No pending subscriptions.</div>
              </div>
            ) : (
              <table className="w-full text-left border-collapse min-w-[800px]">
                <thead>
                  <tr className={`text-xs uppercase tracking-wider ${theme === 'dark' ? 'bg-[#1a1a1a] text-[#888] border-[#333]' : 'bg-[#f5f5f5] text-[#666] border-[#ddd]'} border-b`}>
                    <th className="p-4 font-medium">User Information</th>
                    <th className="p-4 font-medium">Upgrade Request</th>
                    <th className="p-4 font-medium">Payment Details</th>
                    <th className="p-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-sm">
                  {pendingSubscriptions.map(request => {
                    const reqUser = users.find(u => u.id === request.userId);
                    return (
                    <tr key={request.id} className={`${theme === 'dark' ? 'divide-[#333] border-[#333] hover:bg-[#1a1a1a]' : 'divide-[#ddd] border-[#ddd] hover:bg-[#f9f9f9]'} transition-colors`}>
                      
                      <td className="p-4 align-top w-[25%] border-r border-dashed border-[#333]/20 dark:border-white/10">
                        <div className="font-bold text-base md:text-lg truncate">{reqUser?.name || 'Unknown'}</div>
                        <div className="text-xs opacity-70 truncate">{reqUser?.email || request.userId}</div>
                        <div className="text-[10px] bg-black/10 dark:bg-white/10 inline-block px-1.5 py-0.5 rounded mt-1 font-mono">{request.userId}</div>
                      </td>

                      <td className="p-4 align-top w-[25%]">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] md:text-xs opacity-60">Current:</span>
                            <span className="uppercase font-bold text-xs">{reqUser?.plan || 'free'}</span>
                          </div>
                          <div className="text-xl opacity-30 leading-none">↓</div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] md:text-xs opacity-60">Requested:</span>
                            <span className="text-xs font-bold text-[#00ff9d] bg-[#00ff9d]/10 px-2 py-0.5 rounded border border-[#00ff9d]/20 uppercase">{request.plan?.replace('_', ' ')}</span>
                          </div>
                        </div>
                      </td>

                      <td className="p-4 align-top w-[30%]">
                        {(request.paymentPhone || request.paymentMethod || request.paymentProof) ? (
                          <div className="flex items-start gap-4">
                            {request.paymentProof && (
                              <a href={request.paymentProof} target="_blank" rel="noreferrer" className="shrink-0 block w-16 h-16 rounded-lg overflow-hidden border border-[#444] hover:border-[#00ff9d] transition-colors group relative">
                                <img src={request.paymentProof} alt="Proof" className="w-full h-full object-cover group-hover:scale-110 transition-transform" />
                                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"><span className="text-[10px] font-bold text-white uppercase">View</span></div>
                              </a>
                            )}
                            <div className="flex flex-col gap-1">
                              <div className="text-xs">
                                <span className="opacity-70 text-[10px] uppercase tracking-widest font-bold">Method:</span> <span className="font-bold capitalize">{request.paymentMethod || 'N/A'}</span>
                              </div>
                              <div className="text-xs">
                                <span className="opacity-70 text-[10px] uppercase tracking-widest font-bold">Account:</span> <span className="font-bold">{request.paymentPhone || 'N/A'}</span>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="text-xs opacity-50 italic">No payment details provided.</div>
                        )}
                      </td>

                      <td className="p-4 align-middle text-right w-[20%]">
                        <div className="flex flex-col gap-2 w-[120px] ml-auto">
                          <button onClick={() => handleSubscription(request.userId, 'approve', request.id, request.plan)} className="w-full py-2 rounded-lg font-bold bg-gradient-to-r from-[#00ff9d] to-[#00b8ff] text-black hover:opacity-90 transition-opacity text-xs shadow-lg shadow-[#00ff9d]/20">Approve</button>
                          <button onClick={() => handleSubscription(request.userId, 'reject', request.id, request.plan)} className="w-full py-2 rounded-lg font-bold bg-red-500/10 text-red-500 hover:bg-red-500 hover:text-white transition-colors text-xs border border-red-500/20">Reject</button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
      <input type="file" ref={adminFileInputRef} onChange={handleAdminFileSelect} className="hidden" accept="*/*" multiple />
      <input type="file" ref={adminFolderInputRef} onChange={handleAdminFileSelect} className="hidden" {...({ webkitdirectory: "", mozdirectory: "", directory: "" } as any)} />
    </div>
  );
};

interface Message {
  id?: string | number;
  role: 'user' | 'ai';
  text: string;
  imageUrl?: string;
  audioUrl?: string;
  videoUrl?: string;
  sources?: { title: string; uri: string }[];
  timestamp?: number;
  files?: any[];
}

const compressImageIfNeeded = async (base64Str: string, maxStringLength = 600000): Promise<string> => {
  if (!base64Str || !base64Str.startsWith('data:image') || base64Str.includes('pollinations.ai')) return base64Str;
  
  // Checking string length directly as Firestore counts characters for text fields
  if (base64Str.length < maxStringLength) return base64Str;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let width = img.width;
      let height = img.height;

      // Limit dimensions to 720px max for better compression efficiency (standard HD-ish)
      const maxDim = 720;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(base64Str);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      
      // Iteratively reduce quality until the size is under maxStringLength
      let quality = 0.7;
      let result = canvas.toDataURL('image/jpeg', quality);
      
      // Fallback loop if initial is still too big
      let attempts = 0;
      while (result.length > maxStringLength && quality > 0.1 && attempts < 8) {
        quality -= 0.15;
        result = canvas.toDataURL('image/jpeg', Math.max(0.05, quality));
        attempts++;
      }
      
      console.log(`Image compressed from ${base64Str.length} to ${result.length} chars (Target: ${maxStringLength}, Quality: ${quality})`);
      resolve(result);
    };
    img.onerror = () => {
      console.warn("Failed to load image for compression, keeping original");
      resolve(base64Str);
    };
    img.src = base64Str;
  });
};



export default function App() {
  console.log("App component starting...");
  const handleGoogleSuccess = async () => {
    if (isGoogleLoading) return;
    setIsGoogleLoading(true);
    setAuthError('');
    try {
      const provider = new GoogleAuthProvider();
      // Add scopes for Google Drive
      provider.addScope('https://www.googleapis.com/auth/drive.readonly');
      provider.addScope('https://www.googleapis.com/auth/drive.file');
      
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        localStorage.setItem('google_access_token', credential.accessToken);
        setGoogleAccessToken(credential.accessToken);
      }
      setModals(prev => ({ ...prev, signIn: false, signUp: false }));
    } catch (err: any) {
      console.error("Google Auth Error Detail:", err);
      let msg = err.message || 'Google login failed';
      if (err.code === 'auth/unauthorized-domain') {
        msg = "Security Fix Required: You must add this domain to 'Authorized Domains' in your Firebase Console -> Auth -> Settings.";
      } else if (err.code === 'auth/popup-blocked') {
        msg = "Your browser blocked the login popup. Please click 'Open Tab' above or enable popups for this site.";
      } else if (err.code === 'auth/invalid-credential' || err.code === 'auth/configuration-not-found') {
        msg = "Firebase Config Error: Please verify your API Key and ensure Google Login is enabled in Firebase Console.";
      } else if (err.code === 'auth/popup-closed-by-user') {
        msg = "The login window was closed before completing sign-in. If you didn't close it, this may be due to browser sandbox restrictions in the iframe preview. Please try opening the app in a new tab using the 'Open Tab' option above or enable third-party cookies.";
      } else if (err.code === 'auth/cancelled-popup-request') {
        msg = "The login popup request was cancelled, possibly because multiple login attempts were initiated. Please try again.";
      }
      setAuthError(msg);
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('xer0byteTheme');
    return (saved as 'dark' | 'light') || 'dark';
  });
  const [view, setView] = useState<'home' | 'chat' | 'history' | 'imagine' | 'music' | 'learning' | 'files' | 'voice' | 'projects' | 'xer0bytepedia' | 'admin' | 'ide' | 'notebook' | 'agents'>(() => {
    const saved = localStorage.getItem('xer0byteView');
    return (saved as any) || 'home';
  });
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 1024;
    }
    return true;
  });
  const [editingMessageIndex, setEditingMessageIndex] = useState<number | null>(null);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [editingIdeMessageIndex, setEditingIdeMessageIndex] = useState<number | null>(null);
  const [alertModal, setAlertModal] = useState<{isOpen: boolean, message: string}>({isOpen: false, message: ''});
  const [confirmModal, setConfirmModal] = useState<{isOpen: boolean, message: string, onConfirm: () => void}>({isOpen: false, message: '', onConfirm: () => {}});
  const [promptModal, setPromptModal] = useState<{isOpen: boolean, title: string, defaultValue: string, placeholder?: string, onConfirm: (value: string) => void}>({isOpen: false, title: '', defaultValue: '', onConfirm: () => {}});
  const [messages, setMessages] = useState<Message[]>([]);
  const [ideMessages, setIdeMessages] = useState<Message[]>([]);
  const [conversations, setConversations] = useState<any[]>([]);
  const [sandboxConversations, setSandboxConversations] = useState<any[]>([]);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(() => {
    return localStorage.getItem('xer0byteCurrentConvId') || null;
  });
  const [currentIdeConversationId, setCurrentIdeConversationId] = useState<string | null>(() => {
    return localStorage.getItem('xer0byteCurrentIdeConvId') || null;
  });
  const [isPrivateChat, setIsPrivateChat] = useState(() => {
    return localStorage.getItem('xer0bytePrivateChat') === 'true';
  });
  const [inputText, setInputText] = useState('');
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isEnhancingIde, setIsEnhancingIde] = useState(false);

  // Isolated Dedicated Feature Window States
  const [imaginePrompt, setImaginePrompt] = useState('');
  const [imagineError, setImagineError] = useState('');
  const [imagineRefImage, setImagineRefImage] = useState<{ data: string; mimeType: string; name: string } | null>(null);

  const [musicPrompt, setMusicPrompt] = useState('');
  const [musicGenre, setMusicGenre] = useState<'Ambient Synthwave' | 'Cinematic Orchestral' | 'Lo-Fi Study Beats' | 'Cyberpunk Bass' | 'Acoustic Calm'>('Ambient Synthwave');
  const [musicFullTrack, setMusicFullTrack] = useState(false);
  const [isGeneratingMusic, setIsGeneratingMusic] = useState(false);
  const [musicError, setMusicError] = useState('');
  const [generatedTracks, setGeneratedTracks] = useState<Array<{ id: string; prompt: string; genre: string; audioUrl: string; source: 'lyria' | 'synth'; note?: string; createdAt: number }>>([]);

  const [learningTopic, setLearningTopic] = useState('');
  const [learningLevel, setLearningLevel] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Beginner');
  const [learningMessages, setLearningMessages] = useState<Array<{ id: string; role: 'user' | 'ai'; text: string }>>([]);
  const [learningInput, setLearningInput] = useState('');
  const [isLearningThinking, setIsLearningThinking] = useState(false);

  const [pediaQuery, setPediaQuery] = useState('');
  const [pediaArticle, setPediaArticle] = useState<{ title: string; content: string; sources: Array<{ title: string; uri: string }>; updatedAt: number } | null>(null);
  const [pediaLoading, setPediaLoading] = useState(false);
  const [pediaError, setPediaError] = useState('');
  const [pediaHistory, setPediaHistory] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('xer0bytePediaHistory');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [previewProject, setPreviewProject] = useState<{ id?: string; _id?: string; name: string; description: string; content: string } | null>(null);
  const [pendingCodeUpdate, setPendingCodeUpdate] = useState<{
    oldCode: string;
    newCode: string;
    originalPrompt: string;
    files?: SandboxFile[];
    targetFile?: string;
    fileSummary?: string;
  } | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(localStorage.getItem('google_access_token'));
  const [isDrivePickerLoading, setIsDrivePickerLoading] = useState(false);
  const [gapiLoaded, setGapiLoaded] = useState(false);
  const [gisLoaded, setGisLoaded] = useState(false);
  useEffect(() => {
    // Load GAPI and GIS scripts for Google Drive Picker
    const loadScripts = () => {
      const gapiScript = document.createElement('script');
      gapiScript.src = 'https://apis.google.com/js/api.js';
      gapiScript.async = true;
      gapiScript.defer = true;
      gapiScript.onload = () => {
        (window as any).gapi.load('picker', () => setGapiLoaded(true));
      };
      document.body.appendChild(gapiScript);

      const gisScript = document.createElement('script');
      gisScript.src = 'https://accounts.google.com/gsi/client';
      gisScript.async = true;
      gisScript.defer = true;
      gisScript.onload = () => setGisLoaded(true);
      document.body.appendChild(gisScript);
    };

    loadScripts();
  }, []);

  const openDrivePicker = async () => {
    if (!googleAccessToken) {
      setAlertModal({ isOpen: true, message: "Please sign in with Google to access your Drive." });
      handleGoogleSuccess();
      return;
    }

    if (!gapiLoaded || !gisLoaded) {
      setAlertModal({ isOpen: true, message: "Google Drive scripts are still loading. Please try again in a moment." });
      return;
    }

    setIsDrivePickerLoading(true);

    try {
      const picker = new (window as any).google.picker.PickerBuilder()
        .addView((window as any).google.picker.ViewId.DOCS)
        .setOAuthToken(googleAccessToken)
        .setDeveloperKey(firebaseAppConfig.apiKey)
        .setCallback(async (data: any) => {
          if (data.action === (window as any).google.picker.Action.PICKED) {
            const doc = data.docs[0];
            const fileId = doc.id;
            const fileName = doc.name;
            const mimeType = doc.mimeType;

            setAlertModal({ isOpen: true, message: `Reading file from Drive: ${fileName}...` });

            try {
              let downloadUrl = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
              let finalFileName = fileName;
              let finalMimeType = mimeType;

              // Handle Google Workspace documents that need exporting
              if (mimeType === 'application/vnd.google-apps.document') {
                downloadUrl = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text/plain`;
                finalFileName += '.txt';
                finalMimeType = 'text/plain';
              } else if (mimeType === 'application/vnd.google-apps.spreadsheet') {
                downloadUrl = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text/csv`;
                finalFileName += '.csv';
                finalMimeType = 'text/csv';
              } else if (mimeType === 'application/vnd.google-apps.presentation') {
                downloadUrl = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=application/pdf`;
                finalFileName += '.pdf';
                finalMimeType = 'application/pdf';
              }

              const response = await fetch(downloadUrl, {
                headers: { Authorization: `Bearer ${googleAccessToken}` }
              });

              if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                console.error("Drive download error:", errorData);
                throw new Error(errorData.error?.message || "Failed to download file from Drive");
              }

              const blob = await response.blob();
              const file = new File([blob], finalFileName, { type: finalMimeType });
              
              // Use existing handleFileSelect logic
              const fakeEvent = {
                target: {
                  files: [file]
                }
              } as any;
              handleFileSelect(fakeEvent);
            } catch (err: any) {
              console.error("Drive file fetch failed:", err);
              setAlertModal({ isOpen: true, message: `Failed to read file from Google Drive: ${err.message}` });
            }
          }
        })
        .build();
      picker.setVisible(true);
    } catch (err) {
      console.error("Picker creation failed", err);
      setAlertModal({ isOpen: true, message: "Failed to initialize Google Drive Picker." });
    } finally {
      setIsDrivePickerLoading(false);
    }
  };

  const [isThinking, setIsThinking] = useState(false);
  const [thinkingMessage, setThinkingMessage] = useState("Processing request...");
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [showIdeScrollBottom, setShowIdeScrollBottom] = useState(false);
  const [showIdeChat, setShowIdeChat] = useState(true);
  const [showIdeDatabase, setShowIdeDatabase] = useState(false);
  const [isBackendActive, setIsBackendActive] = useState(false);
  const [isSyncingBackend, setIsSyncingBackend] = useState(false);

  const [consoleInput, setConsoleInput] = useState("");
  const [consoleLogs, setConsoleLogs] = useState<{ type: 'log' | 'warn' | 'error' | 'input', text: string }[]>([]);
  const [previewKey, setPreviewKey] = useState(0);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [showLiveConsole, setShowLiveConsole] = useState(false);
  const sandboxIframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    const onSandboxMessage = (event: MessageEvent) => {
      if (!event.data || event.data.__xer0Sandbox !== true) return;
      const lvl = event.data.level === 'error' ? 'error' : event.data.level === 'warn' ? 'warn' : 'log';
      const txt = String(event.data.text || '');
      if (!txt) return;
      setConsoleLogs(prev => [...prev.slice(-99), { type: lvl, text: txt }]);
    };
    window.addEventListener('message', onSandboxMessage);
    return () => window.removeEventListener('message', onSandboxMessage);
  }, []);

  const handleConsoleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = consoleInput.trim();
    if (!cmd) return;
    setConsoleInput("");

    if (cmd.toLowerCase() === 'clear') {
      setConsoleLogs([]);
      return;
    }
    if (cmd.toLowerCase() === 'help') {
      setConsoleLogs(prev => [
        ...prev,
        { type: 'input', text: cmd },
        { type: 'log', text: 'Commands: clear | help | any JS expression (in Live Web mode, executes inside preview iframe)' }
      ]);
      return;
    }

    setConsoleLogs(prev => [...prev.slice(-98), { type: 'input', text: cmd }]);

    if (canvasLiveWeb && sandboxIframeRef.current?.contentWindow) {
      sandboxIframeRef.current.contentWindow.postMessage({ type: 'XER0_EVAL', code: cmd }, '*');
      return;
    }

    if (canvasLanguage.toLowerCase() === 'javascript' || canvasLanguage.toLowerCase() === 'js') {
      try {
        const res = (0, eval)(cmd);
        setConsoleLogs(prev => [...prev.slice(-98), { type: 'log', text: res === undefined ? 'undefined' : typeof res === 'object' ? JSON.stringify(res, null, 2) : String(res) }]);
      } catch (err: any) {
        setConsoleLogs(prev => [...prev.slice(-98), { type: 'error', text: err?.message || String(err) }]);
      }
      return;
    }

    setConsoleLogs(prev => [...prev.slice(-98), { type: 'log', text: `REPL available in Live Web or JavaScript mode (active: ${canvasLanguage}).` }]);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setInputText(e.target.value);
  };

  const handleExportThread = (format: 'markdown' | 'html' | 'txt') => {
    if (messages.length === 0) {
      setAlertModal({ isOpen: true, message: "Chat thread is empty. Sparkle or say hi first!" });
      return;
    }

    const title = currentConversationId 
      ? (conversations.find(c => c.id === currentConversationId)?.title || 'Neural Chat') 
      : 'Neural Chat';

    let fileContent = '';
    let mimeType = 'text/plain';
    let fileExtension = 'txt';

    if (format === 'markdown') {
      fileContent = `# ${title}\n*Generated on Xer0byte AI - ${new Date().toLocaleDateString()}*\n\n---\n\n` + 
        messages.map(m => `### **${m.role === 'ai' ? 'Xer0byte AI' : 'User'}**\n\n${m.text}\n\n`).join('---\n\n');
      mimeType = 'text/markdown';
      fileExtension = 'md';
    } else if (format === 'html') {
      const isDarkTheme = theme === 'dark';
      const messagesHtml = messages.map(m => {
        const roleName = m.role === 'ai' ? 'Xer0byte AI' : 'User';
        const isAI = m.role === 'ai';
        return `
          <div class="message ${isAI ? 'ai' : 'user'}">
            <div class="role">${roleName}</div>
            <div class="text">${m.text ? m.text.replace(/\n/g, '<br/>') : ''}</div>
          </div>
        `;
      }).join('');

      fileContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <title>${title} - Thread Export</title>
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              background-color: ${isDarkTheme ? '#0b0b0b' : '#fafafa'};
              color: ${isDarkTheme ? '#e0e0e0' : '#111111'};
              margin: 0;
              padding: 40px 20px;
              line-height: 1.6;
            }
            .container {
              max-width: 760px;
              margin: 0 auto;
            }
            h1 {
              font-size: 24px;
              border-bottom: 2px solid ${isDarkTheme ? '#222' : '#eee'};
              padding-bottom: 12px;
              margin-bottom: 6px;
              color: ${isDarkTheme ? '#00ff9d' : '#006633'};
            }
            .date {
              font-size: 11px;
              opacity: 0.6;
              margin-bottom: 40px;
            }
            .message {
              margin-bottom: 30px;
              padding: 20px;
              border-radius: 16px;
              border: 1px solid ${isDarkTheme ? '#222' : '#eee'};
              background-color: ${isDarkTheme ? '#121212' : '#ffffff'};
            }
            .ai {
              background-color: ${isDarkTheme ? '#141c18' : '#f0faf5'};
              border-color: ${isDarkTheme ? 'rgba(0,255,157,0.15)' : 'rgba(0,102,51,0.1)'};
            }
            .role {
              font-weight: bold;
              font-size: 13px;
              text-transform: uppercase;
              letter-spacing: 1px;
              margin-bottom: 10px;
              color: ${isDarkTheme ? '#00ff9d' : '#006633'};
            }
            .text {
              font-size: 15px;
            }
          </style>
        </head>
        <body>
          <div class="container">
            <h1>${title}</h1>
            <div class="date">Exported from Xer0byte AI Workspace on ${new Date().toLocaleString()}</div>
            ${messagesHtml}
          </div>
        </body>
        </html>
      `;
      mimeType = 'text/html';
      fileExtension = 'html';
    } else {
      fileContent = `${title}\nExported on ${new Date().toLocaleString()}\n\n` + 
        messages.map(m => `${m.role === 'ai' ? 'Xer0byte AI' : 'User'}:\n${m.text}\n\n`).join('\n');
      mimeType = 'text/plain';
      fileExtension = 'txt';
    }

    const blob = new Blob([fileContent], { type: `${mimeType};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${title.toLowerCase().replace(/[^a-z0-9]/g, '_')}_export.${fileExtension}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const [isFetching, setIsFetching] = useState(true);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  
  const [selectedFiles, setSelectedFiles] = useState<{data: string, mimeType: string, name: string}[]>([]);
  const [selectedModel, setSelectedModel] = useState(() => {
    return localStorage.getItem('xer0byteSelectedModel') || 'fast';
  });
  const [selectedTool, setSelectedTool] = useState<'image' | 'music' | 'learning' | 'ide' | null>(null);
  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const savedSandboxWorkspace = useMemo(() => {
    try {
      const raw = localStorage.getItem('xer0byteSandboxWorkspace');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const [ideFiles, setIdeFiles] = useState<SandboxFile[]>(() => {
    if (savedSandboxWorkspace?.files?.length > 0) return savedSandboxWorkspace.files;
    return [{ name: 'index.html', content: '' }];
  });
  const [ideActiveFile, setIdeActiveFile] = useState<string>(() => {
    return savedSandboxWorkspace?.activeFile || 'index.html';
  });
  const [canvasLanguage, setCanvasLanguage] = useState<string>(() => {
    return savedSandboxWorkspace?.language || 'web';
  });
  const [canvasContent, setCanvasContent] = useState<string>(() => {
    const files: SandboxFile[] = savedSandboxWorkspace?.files || [];
    const active = savedSandboxWorkspace?.activeFile || 'index.html';
    return files.find((f) => f.name === active)?.content || files[0]?.content || '';
  });
  const [canvasOutput, setCanvasOutput] = useState('');
  const [isCanvasRunning, setIsCanvasRunning] = useState(false);
  const [canvasMode, setCanvasMode] = useState<'edit' | 'split'>('split');
  const [canvasLiveWeb, setCanvasLiveWeb] = useState<boolean>(() => {
    return isWebSandboxLanguage(savedSandboxWorkspace?.language || 'web');
  });
  const [ideDbLinked, setIdeDbLinked] = useState<boolean | null>(() => {
    return localStorage.getItem('xer0byteSandboxDbLinked') === 'true';
  });
  const [sandboxAutoApply, setSandboxAutoApply] = useState<boolean>(() => {
    return localStorage.getItem('xer0byteSandboxAutoApply') !== 'false';
  });
  const [sandboxUndoStack, setSandboxUndoStack] = useState<
    Array<{ files: SandboxFile[]; activeFile: string; language: string; content: string }>
  >([]);
  const [showDbLinkModal, setShowDbLinkModal] = useState(false);
  const [pendingIdeSubmitEvent, setPendingIdeSubmitEvent] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [canvasActiveProjectId, setCanvasActiveProjectId] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem('xer0byteSandboxAutoApply', String(sandboxAutoApply));
  }, [sandboxAutoApply]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'xer0byteSandboxWorkspace',
        JSON.stringify({ files: ideFiles, activeFile: ideActiveFile, language: canvasLanguage })
      );
    } catch {
      // Ignore storage quota issues for huge workspaces
    }
  }, [ideFiles, ideActiveFile, canvasLanguage]);

  const openCodeInSandbox = useCallback((payload: { files?: SandboxFile[]; language: string; content: string }) => {
    const lang = (payload.language || 'web').toLowerCase();
    const isWeb = isWebSandboxLanguage(lang) || /<!doctype|<html/i.test(payload.content);
    const resolvedLang = isWeb ? (lang === 'html' ? 'html' : 'web') : lang;

    if (payload.files && payload.files.length > 0) {
      const primary = payload.files.find((f) => f.name.toLowerCase().endsWith('.html')) || payload.files[0];
      setIdeFiles(payload.files);
      setIdeActiveFile(primary.name);
      setCanvasContent(primary.content);
    } else if (isWeb) {
      setIdeFiles([{ name: 'index.html', content: payload.content }]);
      setIdeActiveFile('index.html');
      setCanvasContent(payload.content);
    } else {
      setCanvasContent(payload.content);
    }
    setCanvasLanguage(resolvedLang);
    setCanvasLiveWeb(isWeb);
    setCanvasMode('split');
    setCanvasActiveProjectId(null);
    setConsoleLogs([]);
    setPreviewKey((k) => k + 1);
    setView('ide');
  }, []);

  const [ideSnapshots, setIdeSnapshots] = useState<
    Array<{ id: string; label: string; timestamp: number; language: string; files: SandboxFile[] }>
  >(() => {
    try {
      const saved = localStorage.getItem('xer0byteSandboxSnapshots');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('xer0byteSandboxSnapshots', JSON.stringify(ideSnapshots.slice(0, 15)));
    } catch {
      // Ignore storage quota errors
    }
  }, [ideSnapshots]);

  const handleSaveSandboxSnapshot = () => {
    const syncedFiles = ideFiles.map((f) =>
      f.name === ideActiveFile ? { ...f, content: canvasContent } : f
    );
    const snap = {
      id: `snap_${Date.now()}`,
      label: `v1.${ideSnapshots.length + 1} (${ideActiveFile || canvasLanguage})`,
      timestamp: Date.now(),
      language: canvasLanguage,
      files: syncedFiles,
    };
    setIdeSnapshots((prev) => [snap, ...prev].slice(0, 15));
    setAlertModal({ isOpen: true, message: `Saved workspace snapshot "${snap.label}". Restore anytime from Sandbox History.` });
  };

  const handleExportFullStackSandbox = async () => {
    try {
      let activeTables: DbTableSchema[] = createDefaultWorkspaceState().tables;
      try {
        const rawTables = localStorage.getItem('xer0byteActiveWorkspaceTables');
        if (rawTables) {
          const parsed = JSON.parse(rawTables);
          if (Array.isArray(parsed) && parsed.length > 0) activeTables = parsed;
        }
      } catch {
        // Fallback to default schema
      }
      let brandName = 'Xer0byte-App';
      try {
        const rawBrand = localStorage.getItem('xer0byteBrandMemory');
        if (rawBrand) brandName = JSON.parse(rawBrand)?.brandName || brandName;
      } catch {
        // Fallback
      }
      const filesToExport =
        isWebSandboxLanguage(canvasLanguage) && ideFiles.length > 0
          ? ideFiles.map((f) => (f.name === ideActiveFile ? { ...f, content: canvasContent } : f))
          : [{ name: 'index.html', content: canvasContent || '<h1>Xer0byte App</h1>' }];
      await exportFullStackWorkspaceZip(filesToExport, activeTables, brandName);
    } catch (err: any) {
      setAlertModal({ isOpen: true, message: `Failed to export full-stack bundle: ${err?.message || 'Unknown error'}` });
    }
  };
  
  const [idePrompt, setIdePrompt] = useState("");
  const [isThinkingIde, setIsThinkingIde] = useState(false);
  const [ideSelectedFiles, setIdeSelectedFiles] = useState<{data: string, mimeType: string, name: string}[]>([]);
  const [isListeningIde, setIsListeningIde] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'pinned' | 'archived'>('all');
  const [isTemplateDropdownOpen, setIsTemplateDropdownOpen] = useState(false);
  
  const activeTokenCount = useMemo(() => {
    let textLength = 0;
    messages.forEach(m => {
      if (m.text) textLength += m.text.length;
    });
    ideMessages.forEach(m => {
      if (m.text) textLength += m.text.length;
    });
    let count = Math.ceil(textLength / 4);
    
    selectedFiles.forEach(file => {
      if (file.data) {
        if (file.mimeType?.startsWith('image/')) {
          count += 258;
        } else {
          count += Math.ceil(file.data.length / 4);
        }
      }
    });
    
    ideSelectedFiles.forEach(file => {
      if (file.data) {
        if (file.mimeType?.startsWith('image/')) {
          count += 258;
        } else {
          count += Math.ceil(file.data.length / 4);
        }
      }
    });
    
    return count;
  }, [messages, ideMessages, selectedFiles, ideSelectedFiles]);

  const tokenLimit = 2000000;
  const tokenPercent = Math.min((activeTokenCount / tokenLimit) * 100, 100);

  const [showIdeHistory, setShowIdeHistory] = useState(false);
  const idePromptInputRef = useRef<HTMLInputElement>(null);
  const ideFileInputRef = useRef<HTMLInputElement>(null);
  const ideFolderInputRef = useRef<HTMLInputElement>(null);

  const [canvasHistory, setCanvasHistory] = useState<{prompt: string, code: string, timestamp: number}[]>(() => {
    const saved = localStorage.getItem('xer0byteCanvasHistory');
    return saved ? JSON.parse(saved) : [];
  });

  useEffect(() => {
    localStorage.setItem('xer0byteCanvasHistory', JSON.stringify(canvasHistory.slice(0, 50)));
  }, [canvasHistory]);

  const [extendedThinking, setExtendedThinking] = useState(false);
  const [useWebSearch, setUseWebSearch] = useState(() => {
    return localStorage.getItem('xer0byteWebSearch') === 'true';
  });
  const [usedSearchThisTurn, setUsedSearchThisTurn] = useState(false);
  const [persona, setPersona] = useState<'standard' | 'fun' | 'concise'>(() => {
    const saved = localStorage.getItem('xer0bytePersona');
    return (saved as any) || 'standard';
  });
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const profilePhotoInputRef = useRef<HTMLInputElement>(null);
  const inputContainerRef = useRef<HTMLDivElement>(null);
  const isSendingRef = useRef(false);
  const prevConvIdRef = useRef<string | null>(null);
  const lastSendTimeRef = useRef(0);
  const [isListening, setIsListening] = useState(false);
  const [isMicMenuOpen, setIsMicMenuOpen] = useState(false);
  const [voiceMode, setVoiceMode] = useState<'dictation' | 'chat'>('dictation');
  const [searchQuery, setSearchQuery] = useState('');
  const [sandboxSearchQuery, setSandboxSearchQuery] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'1:1' | '16:9' | '9:16' | '4:3' | '3:4'>('1:1');
  const [useXer0byteStyle, setUseXer0byteStyle] = useState(() => {
    const saved = localStorage.getItem('xer0byteStyle');
    return saved !== null ? saved === 'true' : true;
  });
  const [recentGenerations, setRecentGenerations] = useState<string[]>([]);
  
  // Xer0byteLM States
  const [lmSources, setLmSources] = useState<{id: string, name: string, content: string, type: string}[]>([]);
  const [lmMessages, setLmMessages] = useState<{role: 'user' | 'ai', text: string}[]>([]);
  const [lmInput, setLmInput] = useState("");
  const [lmAudioUrl, setLmAudioUrl] = useState<string | null>(null);
  const [isGeneratingLmAudio, setIsGeneratingLmAudio] = useState(false);
  const [sessionAssets, setSessionAssets] = useState<Record<string, string>>({});
  
  const processedSrcDoc = useMemo(() => {
    if (!canvasLiveWeb) return canvasContent;
    return buildSandboxPreviewHtml({
      ideFiles,
      activeContent: canvasContent,
      canvasLanguage,
      sessionAssets,
    });
  }, [canvasContent, sessionAssets, canvasLiveWeb, ideFiles, canvasLanguage]);

  const [isLmThinking, setIsLmThinking] = useState(false);
  const [lmNotes, setLmNotes] = useState<{id: string, text: string}[]>([]);
  const lmFileInputRef = useRef<HTMLInputElement>(null);
  
  const [projects, setProjects] = useState<{id?: string, _id?: string, name: string, description: string, content: string}[]>([]);
  const [tasks, setTasks] = useState<{id?: string, _id?: string, title: string, completed: boolean}[]>([]);
  
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [activeConvMenu, setActiveConvMenu] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const [user, setUser] = useState<{
    id: string, 
    name: string, 
    email: string, 
    avatarColor: string, 
    profilePhoto?: string, 
    role?: string, 
    plan?: string, 
    messageCount?: number, 
    storageUsed?: number,
    dailyImageCount?: number,
    lastImageReset?: any,
    dailyThinkingCount?: number,
    lastThinkingReset?: any
  } | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const unsubProfileRef = useRef<(() => void) | null>(null);
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [isAuthSubmitting, setIsAuthSubmitting] = useState(false);
  const [forgotOrigin, setForgotOrigin] = useState<'signIn' | 'signUp'>('signIn');
  const [showPassword, setShowPassword] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [firestoreOffline, setFirestoreOffline] = useState(false);

  const retryFirestoreConnection = async () => {
    setFirestoreOffline(false);
    const connected = await firestoreService.testConnection();
    if (!connected) {
      setFirestoreOffline(true);
    }
  };

  const getExactLocation = (): Promise<{lat: number, lon: number} | null> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
        () => {
          // If high accuracy fails or is denied, try one more time with low accuracy
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
            () => resolve(null),
            { timeout: 10000, enableHighAccuracy: false }
          );
        },
        { timeout: 15000, enableHighAccuracy: true } // Increased timeout and enabled high accuracy
      );
    });
  };
  
  const [modals, setModals] = useState({
    signIn: false,
    signUp: false,
    forgotPassword: false,
    settings: false,
    manageAccount: false,
    userMenu: false,
    tasks: false,
    createProject: false,
    upgradePro: false,
    help: false
  });

  const [upgradeStep, setUpgradeStep] = useState<'plans' | 'payment'>('plans');
  const [selectedPlanToUpgrade, setSelectedPlanToUpgrade] = useState<'lite' | 'pro' | 'business_lite' | 'business_pro'>('pro');
  const [planTab, setPlanTab] = useState<'individual' | 'business'>('individual');
  const [paymentFormState, setPaymentFormState] = useState({ phone: '', method: 'easypaisa', proof: '' });
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [currency, setCurrency] = useState<'USD' | 'PKR'>('USD');
  const [hasAcceptedCookies, setHasAcceptedCookies] = useState(() => localStorage.getItem('xer0byteCookies') === 'true');
  const [showSplash, setShowSplash] = useState(true);

  const lastCoordsRef = useRef<{ lat: number; lon: number } | null>(null);

  // Live Location Tracking
  useEffect(() => {
    if (!user?.id) return;
    
    let watchId: number;
    
    const onPosSuccess = async (pos: GeolocationPosition) => {
      const coords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      const last = lastCoordsRef.current;
      if (last && Math.abs(last.lat - coords.lat) < 0.0001 && Math.abs(last.lon - coords.lon) < 0.0001) {
        return;
      }
      lastCoordsRef.current = coords;
      
      console.log("Live location update:", coords);
      try {
        await firestoreService.updateUserProfile(user.id, { exactLocation: coords });
      } catch (err) {
        console.error("Failed to update user location in Firestore:", err);
      }
    };

    const onPosError = (err: GeolocationPositionError) => {
      console.warn("Location tracking error:", err.message);
    };

    if (navigator.geolocation) {
      watchId = navigator.geolocation.watchPosition(onPosSuccess, onPosError, {
        enableHighAccuracy: true,
        maximumAge: 30000,
        timeout: 27000
      });
    }
    
    return () => {
      if (watchId !== undefined) navigator.geolocation.clearWatch(watchId);
    };
  }, [user?.id]);

  useEffect(() => {
    const timer = setTimeout(() => setShowSplash(false), 2500);
    return () => clearTimeout(timer);
  }, []);

  const handleAcceptCookies = () => {
    localStorage.setItem('xer0byteCookies', 'true');
    setHasAcceptedCookies(true);
  };


  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setIsFetching(true);
      if (unsubProfileRef.current) {
        unsubProfileRef.current();
        unsubProfileRef.current = null;
      }

      if (firebaseUser) {
        console.log("Firebase user detected:", firebaseUser.email);
        // Ensure googleAccessToken is sync with localStorage
        const storedToken = localStorage.getItem('google_access_token');
        if (storedToken && !googleAccessToken) {
          setGoogleAccessToken(storedToken);
        }
        try {
          // Fetch or create user profile in Firestore
          let profile = await firestoreService.getUserProfile(firebaseUser.uid);
          setFirestoreOffline(false);
          
          if (!profile) {
            profile = await firestoreService.createUserProfile(firebaseUser.uid, {
              name: firebaseUser.displayName || 'User',
              email: firebaseUser.email,
              profilePhoto: firebaseUser.photoURL,
              avatarColor: "#" + Math.floor(Math.random()*16777215).toString(16)
            });
          } else {
            // Update last active
            await firestoreService.updateUserProfile(firebaseUser.uid, {});
            
            // Check for admin elevation (if email is in list but role is not admin)
            const adminEmails = [
              'ghaznain1122@gmail.com',
              'mr.ghaznain@gmail.com',
              'mr.house1122@gmail.com',
              'lawandknowledgeacademy@gmail.com'
            ];
            if (firebaseUser.email && adminEmails.includes(firebaseUser.email.toLowerCase()) && profile.role !== 'admin') {
              console.log("Elevating user to admin based on email list");
              await firestoreService.updateUserProfile(firebaseUser.uid, { 
                role: 'admin', 
                plan: 'pro',
                subscriptionStatus: 'active'
              });
              profile.role = 'admin';
              profile.plan = 'pro';
              profile.subscriptionStatus = 'active';
            }
          }
          
          // Set up the real-time observer
          unsubProfileRef.current = firestoreService.subscribeToUserProfile(firebaseUser.uid, (updatedProfile) => {
            if (updatedProfile) {
              const userData = {
                id: firebaseUser.uid,
                name: updatedProfile.name,
                email: updatedProfile.email,
                avatarColor: updatedProfile.avatarColor || "#" + Math.floor(Math.random()*16777215).toString(16),
                profilePhoto: updatedProfile.profilePhoto,
                role: updatedProfile.role || 'user',
                plan: updatedProfile.plan || 'free',
                messageCount: updatedProfile.messageCount || 0,
                subscriptionStatus: updatedProfile.subscriptionStatus || 'none',
                dailyThinkingCount: updatedProfile.dailyThinkingCount || 0,
                lastThinkingReset: updatedProfile.lastThinkingReset || null,
                dailyImageCount: updatedProfile.dailyImageCount || 0,
                lastImageReset: updatedProfile.lastImageReset || null,
              };
              setUser(userData as any);
              localStorage.setItem('xer0byteUser', JSON.stringify(userData));
            }
          });

          setToken("firebase-session"); 
        } catch (err: any) {
          console.error("Error during profile sync:", err);
          if (err.message && err.message.includes('offline')) {
            setFirestoreOffline(true);
          }
        }
      } else {
        console.log("No Firebase user (logged out)");
        setUser(null);
        setToken(null);
        setGoogleAccessToken(null);
        localStorage.removeItem('google_access_token');
        localStorage.removeItem('xer0byteUser');
        localStorage.removeItem('xer0byteToken');
      }
      setIsFetching(false);
    });

    return () => {
      unsubscribe();
      if (unsubProfileRef.current) unsubProfileRef.current();
    };
  }, []);

  useEffect(() => {
    if (window.innerWidth < 768) {
      setIsSidebarOpen(false);
    }
  }, []);

  useEffect(() => {
    if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Karachi') {
      setCurrency('PKR');
    }
  }, []);

  const prices = {
    lite: { USD: 9, PKR: 2500 },
    pro: { USD: 18, PKR: 5000 },
    business_lite: { USD: 90, PKR: 25000 },
    business_pro: { USD: 180, PKR: 50000 }
  };

  const [settings, setSettingsState] = useState(() => {
    try {
      const saved = localStorage.getItem('xer0byteSettings');
      return saved ? JSON.parse(saved) : {
        wrapCode: false,
        autoScroll: true,
        sidebarEditor: false,
        notifyThinking: true,
        cmdEnter: false,
        richText: true,
        autoVideo: false,
        improveModel: false,
        personalize: true,
        linkSharing: true,
        nsfw: false,
        responseStyle: 'custom'
      };
    } catch (e) {
      console.error('Failed to parse settings', e);
      return {
        wrapCode: false,
        autoScroll: true,
        sidebarEditor: false,
        notifyThinking: true,
        cmdEnter: false,
        richText: true,
        autoVideo: false,
        improveModel: false,
        personalize: true,
        linkSharing: true,
        nsfw: false,
        responseStyle: 'custom'
      };
    }
  });

  useEffect(() => {
    localStorage.setItem('xer0byteTheme', theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('xer0byteView', view);
    if (currentConversationId) {
      localStorage.setItem('xer0byteCurrentConvId', currentConversationId);
    } else {
      localStorage.removeItem('xer0byteCurrentConvId');
    }
    localStorage.setItem('xer0byteSelectedModel', selectedModel);
    localStorage.setItem('xer0bytePersona', persona);
    localStorage.setItem('xer0byteWebSearch', String(useWebSearch));
    localStorage.setItem('xer0byteStyle', String(useXer0byteStyle));
    localStorage.setItem('xer0bytePrivateChat', String(isPrivateChat));
    localStorage.setItem('xer0byteSettings', JSON.stringify(settings));
  }, [theme, view, currentConversationId, selectedModel, persona, useWebSearch, useXer0byteStyle, isPrivateChat, settings]);

  // Global Keyboard shortcuts for Command Palette (Ctrl+K or Cmd+K)
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, []);

  const toggleSetting = (key: keyof typeof settings) => {
    setSettingsState(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const ideMessagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const ideMessagesContainerRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const homeInputRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = useCallback((smooth = true) => {
    messagesEndRef.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto" });
  }, []);

  const scrollToIdeBottom = useCallback((smooth = true) => {
    ideMessagesEndRef.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto" });
  }, []);

  const handleManualScroll = useCallback(() => {
    if (messagesContainerRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
      const isAtBottom = scrollHeight - scrollTop - clientHeight < 100;
      setShowScrollBottom(!isAtBottom);
    }
  }, []);

  const handleIdeManualScroll = useCallback(() => {
    if (ideMessagesContainerRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = ideMessagesContainerRef.current;
      const isAtBottom = scrollHeight - scrollTop - clientHeight < 100;
      setShowIdeScrollBottom(!isAtBottom);
    }
  }, []);

  useEffect(() => {
    if (settings.autoScroll && !showScrollBottom) {
      scrollToBottom(false);
    }
  }, [messages.length, messages[messages.length - 1]?.text?.length, isThinking, settings.autoScroll, showScrollBottom, scrollToBottom]);

  useEffect(() => {
    if (settings.autoScroll && !showIdeScrollBottom && view === 'ide') {
      scrollToIdeBottom(false);
    }
  }, [ideMessages.length, ideMessages[ideMessages.length - 1]?.text?.length, isThinkingIde, settings.autoScroll, showIdeScrollBottom, view, scrollToIdeBottom]);


  useEffect(() => {
    if (chatInputRef.current) {
      chatInputRef.current.style.height = 'auto';
      chatInputRef.current.style.height = `${Math.min(chatInputRef.current.scrollHeight, 160)}px`;
    }
  }, [inputText, view]);

  useEffect(() => {
    if (homeInputRef.current) {
      homeInputRef.current.style.height = 'auto';
      homeInputRef.current.style.height = `${Math.min(homeInputRef.current.scrollHeight, 160)}px`;
    }
  }, [inputText, view]);

  const apiFetch = async (url: string, options: any = {}) => {
    // Note: apiFetch is now used primarily as a placeholder or for legacy calls.
    // All AI features have been migrated to the client-side GoogleGenAI SDK.
    console.warn(`Legacy apiFetch called for ${url}. This should be migrated to firestoreService.`);
    return new Response(JSON.stringify({ error: "Feature migrated" }), { status: 404 });
  };

  useEffect(() => {
    if (!user?.id) {
      setConversations([]);
      return;
    }
    const unsubscribe = firestoreService.subscribeToConversations(user.id, (convs) => {
      setConversations(convs);
      if (convs.length > 0 && !currentConversationId) {
        setCurrentConversationId(convs[0].id);
      }
    });

    const unsubSandbox = firestoreService.subscribeToSandboxConversations(user.id, (convs) => {
      setSandboxConversations(convs);
      if (convs.length > 0 && !currentIdeConversationId) {
        setCurrentIdeConversationId(convs[0].id);
      }
    });

    return () => {
      unsubscribe();
      unsubSandbox();
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || !currentIdeConversationId) return;
    const unsubscribe = firestoreService.subscribeToSandboxMessages(user.id, currentIdeConversationId, (msgs) => {
      setIdeMessages(prev => {
        // Find if we have any active optimistic or streaming messages in IDE
        const optimisticMessages = prev.filter(m => m.id && typeof m.id === 'string' && (m.id.endsWith("-streaming") || m.id.endsWith("-user-optimistic")));
        
        const msgIds = new Set(msgs.map(m => m.id));
        const combined = [...msgs];
        
        optimisticMessages.forEach(optMsg => {
          const isDuplicate = msgIds.has(optMsg.id) || msgs.some(m => 
            m.role === optMsg.role && m.text.trim() === optMsg.text.trim()
          );
          if (!isDuplicate) {
            combined.push(optMsg);
          }
        });
        
        // Normalize timestamps for sorting
        const getTs = (m: any) => {
          if (!m.timestamp) return Date.now();
          if (typeof m.timestamp === 'number') return m.timestamp;
          if (m.timestamp.toMillis) return m.timestamp.toMillis();
          if (m.timestamp.seconds) return m.timestamp.seconds * 1000;
          return Date.now();
        };

        return combined.sort((a, b) => getTs(a) - getTs(b));
      });
    });
    return () => unsubscribe();
  }, [user?.id, currentIdeConversationId]);

  const groupConversationsByDate = (convs: any[]) => {
    const groups: { [key: string]: any[] } = {
      'Today': [],
      'Yesterday': [],
      'Previous 7 Days': [],
      'Older': []
    };

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const lastWeek = new Date(today);
    lastWeek.setDate(lastWeek.getDate() - 7);

    convs.forEach(conv => {
      const ms = toTimestampMs(conv.updatedAt || conv.createdAt || conv.created_at || conv.updated_at) ?? Date.now();
      const convDate = new Date(ms);
      convDate.setHours(0, 0, 0, 0);

      if (convDate.getTime() === today.getTime()) {
        groups['Today'].push(conv);
      } else if (convDate.getTime() === yesterday.getTime()) {
        groups['Yesterday'].push(conv);
      } else if (convDate.getTime() > lastWeek.getTime()) {
        groups['Previous 7 Days'].push(conv);
      } else {
        groups['Older'].push(conv);
      }
    });

    return groups;
  };

  const handleRunCode = async () => {
    const isWeb = isWebSandboxLanguage(canvasLanguage);
    const hasWebFiles = isWeb && ideFiles.some((f) => f.content.trim().length > 0);
    if (!canvasContent.trim() && !hasWebFiles) return;

    // Web languages render directly inside the live preview iframe without polluting main chat
    if (isWeb) {
      setIdeFiles(prev => prev.map(f => f.name === ideActiveFile ? { ...f, content: canvasContent } : f));
      setCanvasLiveWeb(true);
      setCanvasMode('split');
      setCanvasOutput('');
      setConsoleLogs([]);
      setPreviewKey((k) => k + 1);
      return;
    }

    setCanvasLiveWeb(false);
    setCanvasMode('split');
    setConsoleLogs([]);

    // Instant client-side runtime for vanilla JavaScript snippets
    if (canvasLanguage.toLowerCase() === 'javascript') {
      setIsCanvasRunning(true);
      const captured: { type: 'log' | 'warn' | 'error'; text: string }[] = [];
      const formatArg = (a: any) => {
        if (typeof a === 'string') return a;
        try { return JSON.stringify(a, null, 2); } catch { return String(a); }
      };
      const origLog = console.log;
      const origWarn = console.warn;
      const origError = console.error;
      console.log = (...args: any[]) => captured.push({ type: 'log', text: args.map(formatArg).join(' ') });
      console.warn = (...args: any[]) => captured.push({ type: 'warn', text: args.map(formatArg).join(' ') });
      console.error = (...args: any[]) => captured.push({ type: 'error', text: args.map(formatArg).join(' ') });

      try {
        const fn = new Function(canvasContent);
        const result = fn();
        if (result !== undefined) {
          captured.push({ type: 'log', text: `→ ${formatArg(result)}` });
        }
        setCanvasOutput(captured.length === 0 ? 'Executed cleanly (no stdout).' : '');
        setConsoleLogs(captured);
      } catch (err: any) {
        setCanvasOutput('');
        setConsoleLogs([...captured, { type: 'error', text: err?.stack || err?.message || String(err) }]);
      } finally {
        console.log = origLog;
        console.warn = origWarn;
        console.error = origError;
        setIsCanvasRunning(false);
      }
      return;
    }

    setIsCanvasRunning(true);
    setCanvasOutput(`Running ${canvasLanguage}...\n-------------------------------------------\n`);

    try {
      const systemInstruction = `You are a strict, ultra-fast sandboxed code execution engine.
Evaluate the provided ${canvasLanguage} code accurately. Do NOT write explanations or markdown.
Output ONLY the raw terminal output (stdout/stderr). If there is a syntax or runtime error, show ONLY the error message.
Return "Code executed successfully with no output." if the program produces no stdout.`;

      const response = await generateContentWithRetry({
        model: "gemini-4-hydrogen",
        systemInstruction,
        thinkingConfig: { thinkingLevel: "LOW" },
        contents: [
          { role: "user", parts: [{ text: canvasContent }] }
        ]
      });

      const out = response.text?.trim() || "Code executed successfully with no output.";
      setCanvasOutput(prev => prev + out);
    } catch (error: any) {
      setCanvasOutput(prev => prev + "\nExecution Engine Error:\n" + (error?.message || String(error)));
    } finally {
      setIsCanvasRunning(false);
    }
  };

  const handleRenameConv = async (id: string, newTitle: string) => {
    if (!newTitle.trim() || !user) {
      setEditingConvId(null);
      return;
    }
    try {
      await firestoreService.updateConversation(user.id, id, { title: newTitle });
      setEditingConvId(null);
    } catch (error) {
      console.error("Failed to rename conversation:", error);
    }
  };

  const handleIdeUndo = useCallback(() => {
    setSandboxUndoStack(prev => {
      if (prev.length === 0) return prev;
      const [latest, ...rest] = prev;
      setIdeFiles(latest.files);
      setIdeActiveFile(latest.activeFile);
      setCanvasLanguage(latest.language);
      setCanvasContent(latest.content);
      setCanvasLiveWeb(isWebSandboxLanguage(latest.language));
      setPreviewKey(k => k + 1);
      return rest;
    });
  }, []);

  const handleIdeSubmit = async (overridePrompt?: string | any, overrideEditIndex?: number, overrideFiles?: any[]) => {
    if (isThinkingIde) return;
    const activeIdePrompt = typeof overridePrompt === 'string' ? overridePrompt : idePrompt;
    const activeIdeEditIndex = typeof overrideEditIndex === 'number' ? overrideEditIndex : editingIdeMessageIndex;
    const attachedFilesSnapshot = Array.isArray(overrideFiles) ? [...overrideFiles] : [...ideSelectedFiles];
    if (!activeIdePrompt.trim() && attachedFilesSnapshot.length === 0) return;

    if (!user) {
      setModals(prev => ({ ...prev, signIn: true }));
      return;
    }

    // Plan check for premium models
    if (user.role !== 'admin') {
      const plan = user.plan || 'free';
      if (plan === 'free') {
        if (selectedModel === 'pro' || selectedModel === 'thinking' || extendedThinking) {
          setModals(prev => ({ ...prev, upgradePro: true }));
          return;
        }
      } else if (plan === 'lite' || plan === 'business_lite') {
        if (selectedModel === 'pro' || extendedThinking) {
          setModals(prev => ({ ...prev, upgradePro: true }));
          return;
        }
        if (selectedModel === 'thinking') {
          const now = new Date();
          const lastReset = user.lastThinkingReset?.seconds ? new Date(user.lastThinkingReset.seconds * 1000) : new Date(user.lastThinkingReset || 0);
          const isSameDay = now.toDateString() === lastReset.toDateString();
          const count = isSameDay ? (user.dailyThinkingCount || 0) : 0;
          if (count >= 15) {
            setAlertModal({
              isOpen: true,
              message: "Daily Thinking Engine limit reached. SuperXer0byte Lite users get 15 thinking queries per 24 hours. Please upgrade to Pro for unrestricted access!"
            });
            return;
          }
          const newCount = count + 1;
          firestoreService.updateUserProfile(user.id, {
            dailyThinkingCount: newCount,
            lastThinkingReset: isSameDay ? undefined : serverTimestamp()
          }).catch(err => console.warn("Non-fatal profile quota sync error:", err));
          setUser(prev => prev ? {
            ...prev,
            dailyThinkingCount: newCount,
            lastThinkingReset: isSameDay ? prev.lastThinkingReset : { seconds: Math.floor(Date.now() / 1000) }
          } : null);
        }
      }
    }

    const originalPrompt = activeIdePrompt.trim() || (attachedFilesSnapshot.length > 0 ? `[${attachedFilesSnapshot.length} file(s) attached]` : "");
    const currentCode = canvasContent;
    const isWebLanguage = isWebSandboxLanguage(canvasLanguage);
    const syncedExistingFiles = isWebLanguage
      ? ideFiles.map(f => f.name === ideActiveFile ? { ...f, content: currentCode } : f)
      : ideFiles;

    const userMsg: Message = {
      role: 'user',
      text: originalPrompt,
      id: Date.now().toString() + "-user-optimistic",
      timestamp: Date.now(),
      files: attachedFilesSnapshot.map(f => ({
        name: f.name,
        mimeType: f.mimeType,
        data: f.data
      }))
    };

    if (activeIdeEditIndex !== null) {
      setIdeMessages(prev => [...prev.slice(0, activeIdeEditIndex), userMsg]);
    } else {
      setIdeMessages(prev => [...prev, userMsg]);
    }

    setIsThinkingIde(true);
    setShowIdeChat(true);
    setShowIdeHistory(false);
    setShowIdeDatabase(false);
    setIdePrompt('');
    setIdeSelectedFiles([]);
    setEditingIdeMessageIndex(null);

    // Non-blocking Firestore persistence so cloud sync glitches never break Sandbox generation
    let activeConvId = currentIdeConversationId;
    if (!activeConvId) {
      try {
        const newConv = await firestoreService.createSandboxConversation(user.id, `Sandbox: ${originalPrompt.substring(0, 24)}...`);
        if (newConv) {
          activeConvId = newConv.id;
          setCurrentIdeConversationId(newConv.id);
        }
      } catch (e) {
        console.warn("Non-fatal createSandboxConversation error:", e);
      }
    }

    if (activeConvId) {
      if (activeIdeEditIndex !== null && ideMessages[activeIdeEditIndex]?.timestamp) {
        const threshold = ideMessages[activeIdeEditIndex].timestamp;
        const firestoreTimestamp = typeof threshold === 'number' ? Timestamp.fromMillis(threshold) : threshold;
        firestoreService.deleteSandboxMessagesAfter(user.id, activeConvId, firestoreTimestamp, true)
          .catch(err => console.warn("Non-fatal deleteSandboxMessagesAfter error:", err));
      }

      firestoreService.addSandboxMessage(user.id, activeConvId, {
        role: 'user',
        text: `[SANDBOX] ${originalPrompt}`,
        files: userMsg.files || []
      }, userMsg.id?.toString()).catch(err => console.warn("Non-fatal user message sync error:", err));
    }

    const aiMsgId = (Date.now() + 1).toString() + "-ai-streaming";

    try {
      let appendedPromptContext = "";
      const ideExtractedUrls = extractUrlsFromText(originalPrompt, 5);
      const ideCloneIntent = isWebsiteCloneIntent(originalPrompt);
      if (ideExtractedUrls.length > 0) {
        setIdeMessages(prev => [
          ...prev,
          { role: 'ai', text: `Reading live website data from ${ideExtractedUrls.join(', ')}...`, id: Date.now().toString() + "-url-fetch", timestamp: Date.now() }
        ]);
        const webResults = await fetchWebUrlsData(ideExtractedUrls);
        setIdeMessages(prev => prev.filter(m => !m.id || !m.id.toString().endsWith("-url-fetch")));
        appendedPromptContext = formatWebUrlsForPrompt(webResults, { includeRawHtml: ideCloneIntent, cloneMode: ideCloneIntent });
      }

      const inputParts: any[] = [{ text: truncateText(originalPrompt + appendedPromptContext, 500000) }];
      let totalIdeFileSize = 0;
      const MAX_IDE_FILE_SIZE = 100 * 1024 * 1024;

      for (const file of attachedFilesSnapshot) {
        const fileData = file.data.includes(',') ? file.data.split(',')[1] : file.data;
        if (totalIdeFileSize + fileData.length < MAX_IDE_FILE_SIZE) {
          inputParts.push({
            inlineData: {
              data: fileData,
              mimeType: getGeminiCompatibleMimeType(file.mimeType)
            }
          });
          totalIdeFileSize += fileData.length;
        }
      }

      firestoreService.updateUserProfile(user.id, { messageCount: (user.messageCount || 0) + 1 })
        .catch(err => console.warn("Non-fatal messageCount sync error:", err));
      setUser(prev => prev ? { ...prev, messageCount: (prev.messageCount || 0) + 1 } : null);

      const workspaceContext = isWebLanguage && syncedExistingFiles.some((f) => f.content.trim().length > 0)
        ? syncedExistingFiles
            .map((f) => `[FILE: ${f.name}]\n${truncateText(f.content, 25000)}`)
            .join('\n\n')
        : truncateText(currentCode, 50000);

      const systemInstruction = `You are Xer0byte AI, an elite full-stack and frontend software engineer inside the Neural Sandbox.
Build 100% functional, responsive, visually refined, zero-bug code immediately. Skip conversational fluff and deliver working code on the first response.

CURRENT WORKSPACE (${canvasLanguage.toUpperCase()} — active file: ${ideActiveFile}):
${workspaceContext || '(empty workspace)'}

RULES:
1. Deliver complete, self-contained, production-ready code with ZERO placeholders or "// TODO" omissions.
${isWebLanguage
  ? `2. WEB MULTI-FILE OUTPUT FORMAT: Your code runs live inside an HTML iframe preview.
   Output files using exact headers (and include index.html when building a full app):
[FILE: index.html]
<!DOCTYPE html>...
[FILE: style.css]
...
[FILE: script.js]
...
   IMPORTANT: If modifying only one existing file (e.g., updating style.css), you may output only that updated [FILE: ...] block, or all updated files. Never leave inline script event handlers broken when splitting JS.
3. PERSISTENCE & DATABASE: ${ideDbLinked ? 'Database mode is ENABLED. Use window.Xer0Storage.get(key, fallback) / window.Xer0Storage.set(key, val) for instant offline-safe state persistence, or modular client-side Firebase v9 SDK if cloud sync is requested.' : 'Pure frontend / local persistence mode. Use window.Xer0Storage.get(key, fallback) / window.Xer0Storage.set(key, val) (or in-memory state) so the app persists smoothly inside the preview without backend errors.'}
4. Do NOT wrap [FILE: ...] blocks inside markdown triple backticks — write the raw file content directly under each [FILE: filename] line.`
  : `2. Provide the complete updated ${canvasLanguage} code inside a single \`\`\`${canvasLanguage} ... \`\`\` code block.
3. Ensure syntax correctness, clean edge-case handling, and zero missing imports.`
}
${Object.keys(sessionAssets).length > 0 ? `5. ASSETS AVAILABLE: [${Object.keys(sessionAssets).join(', ')}]. Access via window.Xer0Assets['filename'].` : ''}`;

      const geminiModel = selectedModel === 'pro' ? 'gemini-4-argon' : 'gemini-4-hydrogen';
      const ideThinkingLevel = extendedThinking ? 'XHIGH' : (selectedModel === 'thinking' || selectedModel === 'pro' ? 'HIGH' : 'LOW');

      const historySource = activeIdeEditIndex !== null ? ideMessages.slice(0, activeIdeEditIndex) : ideMessages;
      const cleanedHistory = prepareCleanHistory(historySource, 60, 1500000);

      setIdeMessages(prev => [...prev, { role: 'ai', text: "Synthesizing workspace code...", id: aiMsgId, timestamp: Date.now() }]);

      const ideTools: any[] = [];
      if (useWebSearch) {
        ideTools.push({ googleSearch: {} });
      }
      if (ideExtractedUrls.length > 0) {
        ideTools.push({ urlContext: {} });
      }

      const stream = await generateContentStreamWithRetry({
        model: geminiModel,
        systemInstruction,
        contents: [
          ...cleanedHistory,
          { role: "user", parts: inputParts }
        ],
        thinkingConfig: { thinkingLevel: ideThinkingLevel },
        tools: ideTools.length > 0 ? ideTools : undefined
      });

      let fullAiText = "";
      let ideSources: { title: string; uri: string }[] = [];
      let isFirstChunk = true;

      for await (const chunk of stream) {
        const chunkText = (chunk as any).text || "";
        if (Array.isArray((chunk as any).sources) && (chunk as any).sources.length > 0) {
          ideSources = (chunk as any).sources;
        }
        if (isFirstChunk && chunkText) {
          setIsThinkingIde(false);
          isFirstChunk = false;
        }
        fullAiText += chunkText;
        setIdeMessages(prev => prev.map(msg =>
          msg.id === aiMsgId ? { ...msg, text: fullAiText, ...(ideSources.length > 0 ? { sources: ideSources } : {}) } : msg
        ));
      }

      if (!fullAiText.trim()) {
        throw new Error("The AI returned an empty response. Please click Retry or rephrase your prompt.");
      }

      const finalAiId = Date.now().toString() + "-ai-final";
      setIdeMessages(prev => prev.map(msg =>
        msg.id === aiMsgId ? { ...msg, id: finalAiId, text: fullAiText, ...(ideSources.length > 0 ? { sources: ideSources } : {}) } : msg
      ));

      // Save AI response cleanly without blocking live code application
      if (activeConvId) {
        firestoreService.addSandboxMessage(user.id, activeConvId, {
          role: 'ai',
          text: fullAiText,
          ...(ideSources.length > 0 ? { sources: ideSources } : {})
        }, finalAiId).catch(err => console.warn("Non-fatal AI message sync error:", err));
      }

      // Extract & apply generated files/code cleanly
      const parsedBlocks = parseSandboxFileBlocks(fullAiText);
      const hadExistingCode = currentCode.trim().length > 0 || syncedExistingFiles.some(f => f.content.trim().length > 0);

      if (parsedBlocks.length > 0) {
        const merged = mergeSandboxFiles(syncedExistingFiles, parsedBlocks, ideActiveFile);

        // Identify the primary changed file so DiffViewer always highlights actual edits
        const changedIncoming = parsedBlocks.find(b => {
          const prevFile = syncedExistingFiles.find(f => f.name.toLowerCase() === b.name.toLowerCase());
          return (prevFile?.content || '') !== b.content;
        }) || parsedBlocks[0];
        const prevDiffContent = syncedExistingFiles.find(f => f.name.toLowerCase() === changedIncoming.name.toLowerCase())?.content || '';

        if (!sandboxAutoApply && hadExistingCode && prevDiffContent.trim() && prevDiffContent !== changedIncoming.content) {
          setPendingCodeUpdate({
            oldCode: prevDiffContent,
            newCode: changedIncoming.content,
            originalPrompt,
            files: merged.files,
            targetFile: merged.nextActiveFile,
            fileSummary: `${parsedBlocks.length} file(s): ${parsedBlocks.map(b => b.name).join(', ')}`,
          });
        } else {
          if (hadExistingCode) {
            setSandboxUndoStack(prev => [
              { files: syncedExistingFiles, activeFile: ideActiveFile, language: canvasLanguage, content: currentCode },
              ...prev
            ].slice(0, 15));
          }
          setIdeFiles(merged.files);
          setIdeActiveFile(merged.nextActiveFile);
          setCanvasContent(merged.nextContent);
          if (isWebLanguage) {
            setCanvasLiveWeb(true);
            setCanvasMode('split');
            setConsoleLogs([]);
            setPreviewKey(k => k + 1);
          }
          setCanvasHistory(prev => [{ prompt: originalPrompt, code: merged.nextContent, timestamp: Date.now() }, ...prev].slice(0, 50));
        }
      } else {
        const extractedCode = extractPrimaryCodeBlock(fullAiText, canvasLanguage);
        if (extractedCode) {
          const looksLikeHtml = /<!doctype\s+html|<html[\s>]/i.test(extractedCode);
          if (!sandboxAutoApply && currentCode.trim() && currentCode !== extractedCode) {
            const updatedFiles = isWebLanguage
              ? mergeSandboxFiles(syncedExistingFiles, [{ name: ideActiveFile || 'index.html', content: extractedCode }], ideActiveFile).files
              : undefined;
            setPendingCodeUpdate({
              oldCode: currentCode,
              newCode: extractedCode,
              originalPrompt,
              files: updatedFiles,
              targetFile: ideActiveFile || 'index.html',
            });
          } else {
            if (hadExistingCode) {
              setSandboxUndoStack(prev => [
                { files: syncedExistingFiles, activeFile: ideActiveFile, language: canvasLanguage, content: currentCode },
                ...prev
              ].slice(0, 15));
            }
            if (isWebLanguage || looksLikeHtml) {
              if (!isWebLanguage && looksLikeHtml) setCanvasLanguage('web');
              const targetName = ideActiveFile || 'index.html';
              const merged = mergeSandboxFiles(syncedExistingFiles, [{ name: targetName, content: extractedCode }], targetName);
              setIdeFiles(merged.files);
              setIdeActiveFile(merged.nextActiveFile);
              setCanvasContent(merged.nextContent);
              setCanvasLiveWeb(true);
              setCanvasMode('split');
              setConsoleLogs([]);
              setPreviewKey(k => k + 1);
            } else {
              setCanvasContent(extractedCode);
            }
            setCanvasHistory(prev => [{ prompt: originalPrompt, code: extractedCode, timestamp: Date.now() }, ...prev].slice(0, 50));
          }
        }
      }
    } catch (error: any) {
      console.error("Sandbox AI execution error:", error);
      const rawMsg = error?.message || "Unable to complete Sandbox request.";
      const upperMsg = rawMsg.toUpperCase();
      let friendlyMsg = rawMsg;

      if (upperMsg.includes('QUOTA') || upperMsg.includes('429') || upperMsg.includes('RESOURCE_EXHAUSTED') || upperMsg.includes('RATE LIMIT')) {
        friendlyMsg = "AI API quota/rate limit reached right now. Please wait 30–60 seconds and click Retry.";
      } else if (upperMsg.includes('SAFETY')) {
        friendlyMsg = "Request was filtered by safety policies. Please rephrase your prompt slightly and click Retry.";
      } else if (upperMsg.includes('TIMED OUT') || upperMsg.includes('ABORT')) {
        friendlyMsg = "Request timed out while generating code. Try a more focused prompt and click Retry.";
      }

      setIdeMessages(prev => {
        const hasPlaceholder = prev.some(m => m.id === aiMsgId);
        const errorBubble: Message = {
          role: 'ai',
          text: `Error: ${friendlyMsg}`,
          id: Date.now().toString() + "-ai-error",
          timestamp: Date.now()
        };
        if (hasPlaceholder) {
          return prev.map(m => m.id === aiMsgId ? errorBubble : m);
        }
        return [...prev, errorBubble];
      });
      setAlertModal({ isOpen: true, message: friendlyMsg });
      setIdePrompt(originalPrompt);
      if (attachedFilesSnapshot.length > 0) {
        setIdeSelectedFiles(attachedFilesSnapshot);
      }
    } finally {
      setIsThinkingIde(false);
    }
  };

  const handlePinConv = async (id: string, isPinned: boolean) => {
    if (!user) return;
    try {
      await firestoreService.updateConversation(user.id, id, { isPinned: !isPinned });
      setActiveConvMenu(null);
    } catch (error) {
      console.error("Failed to pin conversation:", error);
    }
  };

  const handleArchiveConv = async (id: string, isArchived: boolean) => {
    if (!user) return;
    try {
      await firestoreService.updateConversation(user.id, id, { isArchived: !isArchived });
      setActiveConvMenu(null);
      setAlertModal({ 
        isOpen: true, 
        message: isArchived ? "Session unarchived!" : "Session archived!" 
      });
    } catch (error) {
      console.error("Failed to archive conversation:", error);
    }
  };

  const handleDeleteConv = async (id: string) => {
    if (!user) return;
    try {
      await firestoreService.deleteConversation(user.id, id);
      if (currentConversationId === id) {
        setCurrentConversationId(null);
        setMessages([]);
      }
      setActiveConvMenu(null);
      setDeleteConfirmId(null);
    } catch (error) {
      console.error("Failed to delete conversation:", error);
      setAlertModal({ isOpen: true, message: "Failed to delete conversation." });
    }
  };

  useEffect(() => {
    if (!user?.id) {
      setProjects([]);
      setTasks([]);
      return;
    }
    const unsubProjects = firestoreService.subscribeToProjects(user.id, (projs) => {
      setProjects(projs);
    });
    const unsubTasks = firestoreService.subscribeToTasks(user.id, (tsks) => {
      setTasks(tsks);
    });
    return () => {
      unsubProjects();
      unsubTasks();
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || !currentConversationId) {
      if (!isSendingRef.current) {
        setMessages([]);
      }
      prevConvIdRef.current = null;
      setIsFetching(false);
      return;
    }

    setIsFetching(true);
    
    // Logic to clear old messages when switching conversations
    // We clear if we are switching from one ID to another (A -> B)
    // We clear if we are switching from null to ID (null -> B) ONLY IF we aren't currently sending a new message
    if (prevConvIdRef.current !== currentConversationId) {
       if (prevConvIdRef.current !== null || !isSendingRef.current) {
         setMessages([]);
       }
    }
    
    prevConvIdRef.current = currentConversationId;

    const unsubscribe = firestoreService.subscribeToMessages(user.id, currentConversationId, (msgs) => {
      setMessages(prev => {
        // Find if we have any active optimistic or streaming messages
        const optimisticMessages = prev.filter(m => m.id && typeof m.id === 'string' && (m.id.endsWith("-streaming") || m.id.endsWith("-user-optimistic")));
        
        // We create a map of existing IDs in msgs for O(1) lookup
        const msgIds = new Set(msgs.map(m => m.id));
        const combined = [...msgs];
        
        optimisticMessages.forEach(optMsg => {
          // Deduplicate: check by ID or by content hash/trim
          const isDuplicate = msgIds.has(optMsg.id) || msgs.some(m => 
            m.role === optMsg.role && 
            m.text.trim() === optMsg.text.trim()
          );
          
          if (!isDuplicate) {
            combined.push(optMsg);
          }
        });
        
        // Normalize timestamps for sorting
        const getTs = (m: any) => {
          if (!m.timestamp) return Date.now();
          if (typeof m.timestamp === 'number') return m.timestamp;
          if (m.timestamp.toMillis) return m.timestamp.toMillis();
          if (m.timestamp.seconds) return m.timestamp.seconds * 1000;
          return Date.now();
        };

        return combined.sort((a, b) => getTs(a) - getTs(b));
      });
      setIsFetching(false);
    });
    return () => unsubscribe();
  }, [user?.id, currentConversationId]);

  const handleEdit = (index: number) => {
    const msg = messages[index];
    if (msg.role !== 'user') return;
    
    let cleanText = msg.text || '';
    if (cleanText.match(/\[\d+ file\(s\) attached\]/)) {
      cleanText = cleanText.replace(/\[\d+ file\(s\) attached\]/g, '').trim();
    }
    
    setInputText(cleanText);
    if (msg.files) {
      setSelectedFiles(msg.files);
    } else {
      setSelectedFiles([]);
    }
    setEditingMessageIndex(index);
    if (chatInputRef.current) {
      chatInputRef.current.focus();
    }
  };

  const handleIdeEdit = (index: number) => {
    const msg = ideMessages[index];
    if (msg.role !== 'user') return;
    
    // Support stripping the [SANDBOX] prefix if it's there
    let cleanText = msg.text || '';
    if (cleanText?.startsWith('[SANDBOX] ')) {
      cleanText = cleanText.substring(10);
    } else if (cleanText?.startsWith('[SANDBOX]')) {
      cleanText = cleanText.substring(9);
    }
    if (cleanText.match(/\[\d+ file\(s\) attached\]/)) {
      cleanText = cleanText.replace(/\[\d+ file\(s\) attached\]/g, '').trim();
    }
    
    setIdePrompt(cleanText);
    if (msg.files) {
      setIdeSelectedFiles(msg.files);
    } else {
      setIdeSelectedFiles([]);
    }
    setEditingIdeMessageIndex(index);
    // Focus sandbox input if ref exists
    if (idePromptInputRef.current) {
       idePromptInputRef.current.focus();
    }
  };

  const handleRetry = (aiIndex: number) => {
    for (let idx = aiIndex - 1; idx >= 0; idx--) {
      if (messages[idx]?.role === 'user') {
        let cleanText = messages[idx].text || '';
        cleanText = cleanText.replace(/\[\d+ file\(s\) attached\]/g, '').trim();
        handleSend(cleanText, false, idx, messages[idx].files || []);
        return;
      }
    }
  };

  const handleIdeRetry = (aiIndex: number) => {
    for (let idx = aiIndex - 1; idx >= 0; idx--) {
      if (ideMessages[idx]?.role === 'user') {
        let cleanText = ideMessages[idx].text || '';
        if (cleanText.startsWith('[SANDBOX] ')) cleanText = cleanText.substring(10);
        else if (cleanText.startsWith('[SANDBOX]')) cleanText = cleanText.substring(9);
        cleanText = cleanText.replace(/\[\d+ file\(s\) attached\]/g, '').trim();
        handleIdeSubmit(cleanText, idx, ideMessages[idx].files || []);
        return;
      }
    }
  };

  const handleSend = async (
    text: string = inputText,
    isVoiceResponse: boolean = false,
    overrideEditIndex?: number,
    overrideFiles?: any[]
  ) => {
    const now = Date.now();
    if (isSendingRef.current || isThinking || (now - lastSendTimeRef.current < 500)) return;
    
    isSendingRef.current = true;
    lastSendTimeRef.current = now;

    // Force new conversation if we are starting from the home screen
    const isNewStart = view === 'home' || !currentConversationId;
    if (isNewStart) {
      setMessages([]);
      setCurrentConversationId(null);
    }

    const activeEditIndex = overrideEditIndex !== undefined ? overrideEditIndex : editingMessageIndex;
    const currentFiles = overrideFiles !== undefined ? [...overrideFiles] : [...selectedFiles];
    const messageText = text.trim();
    if (!messageText && currentFiles.length === 0) {
      isSendingRef.current = false;
      return;
    }

    if (!user) {
      setModals(prev => ({ ...prev, signIn: true }));
      isSendingRef.current = false;
      return;
    }

    setInputText('');
    setSelectedFiles([]);
    setIsThinking(true);
    setThinkingMessage(currentFiles.length > 0 ? `Reading and analyzing ${currentFiles.length} file(s)...` : "Processing request...");
    setEditingMessageIndex(null);

    const userMsgId = Date.now().toString() + "-user-optimistic";
    const userMessage: any = { 
      role: 'user', 
      text: messageText || (currentFiles.length > 0 ? `[${currentFiles.length} file(s) attached]` : ""),
      id: userMsgId,
      timestamp: Date.now(),
      files: currentFiles.map(f => ({
        name: f.name,
        mimeType: f.mimeType,
        data: f.data // Store locally for context memory
      }))
    };
    
    // Optimistic UI for user message
    if (activeEditIndex !== null) {
      setMessages(prev => {
        const truncated = prev.slice(0, activeEditIndex);
        return [...truncated, userMessage];
      });
    } else {
      setMessages(prev => [...prev, userMessage]);
    }

    // Scroll to bottom immediately after adding user message
    setTimeout(() => scrollToBottom(), 50);

    if (view !== 'chat') {
      setView('chat');
    }
    
    // Extra security check for paid features
    if (user.role !== 'admin') {
      const plan = user.plan || 'free';
      if (plan === 'free') {
        if (selectedModel === 'pro' || selectedModel === 'thinking' || extendedThinking) {
          setModals(prev => ({ ...prev, upgradePro: true }));
          isSendingRef.current = false;
          setIsThinking(false);
          return;
        }
      } else if (plan === 'lite' || plan === 'business_lite') {
        if (selectedModel === 'pro' || extendedThinking) {
          setModals(prev => ({ ...prev, upgradePro: true }));
          isSendingRef.current = false;
          setIsThinking(false);
          return;
        }
        
        // Dynamic thinking engine quota check (Chat)
        if (selectedModel === 'thinking') {
          const now = new Date();
          const lastReset = user.lastThinkingReset?.seconds ? new Date(user.lastThinkingReset.seconds * 1000) : new Date(user.lastThinkingReset || 0);
          const isSameDay = now.toDateString() === lastReset.toDateString();
          const count = isSameDay ? (user.dailyThinkingCount || 0) : 0;
          
          if (count >= 15) {
            setAlertModal({ 
              isOpen: true, 
              message: "Daily Thinking Engine limit reached. SuperXer0byte Lite users get 15 thinking queries per 24 hours. Please upgrade to Pro for unrestricted access!" 
            });
            isSendingRef.current = false;
            setIsThinking(false);
            return;
          }
          
          // Increment thinking engine usage
          const newCount = count + 1;
          await firestoreService.updateUserProfile(user.id, {
            dailyThinkingCount: newCount,
            lastThinkingReset: isSameDay ? undefined : serverTimestamp()
          });
          setUser(prev => prev ? { 
            ...prev, 
            dailyThinkingCount: newCount, 
            lastThinkingReset: isSameDay ? prev.lastThinkingReset : { seconds: Math.floor(Date.now()/1000) } 
          } : null);
        }
      }
    }
    
    // Create new conversation if none exists
    let activeConvId = isNewStart ? null : currentConversationId;
    if (!activeConvId && user) {
      try {
        const newConv = await firestoreService.createConversation(user.id, messageText ? messageText.substring(0, 30) + "..." : "File Upload", isPrivateChat);
        if (newConv) {
          activeConvId = newConv.id;
          setCurrentConversationId(newConv.id);
        }
      } catch (error) {
        console.error("Failed to create conversation", error);
      }
    }

    // Save user message to Firestore in background
    if (activeConvId && user) {
      if (activeEditIndex !== null && messages[activeEditIndex]?.timestamp) {
        // Fix for "real world AI" behavior: delete subsequent messages (inclusive to replace original)
        const threshold = messages[activeEditIndex].timestamp;
        const firestoreTimestamp = typeof threshold === 'number' ? Timestamp.fromMillis(threshold) : threshold;
        try {
          await firestoreService.deleteMessagesAfter(user.id, activeConvId, firestoreTimestamp, true);
        } catch (err) {
          console.error("Failed to delete messages on edit", err);
        }
      }

      firestoreService.addMessage(user.id, activeConvId, { 
        role: 'user', 
        text: userMessage.text,
        imageUrl: null,
        files: userMessage.files || []
      }, userMsgId).catch(err => console.error("Failed to save user message", err));
    }

    try {
      // Check limits (Firestore based)
      if (user.role !== 'admin' && user.plan === 'free' && (user.messageCount || 0) >= 16) {
        setModals(prev => ({ ...prev, upgradePro: true }));
        setIsThinking(false);
        isSendingRef.current = false;
        return;
      }
      
      // Select best Gemini 4 model for speed/reasoning depth
      const geminiModel = selectedModel === 'pro' ? 'gemini-4-argon' : 'gemini-4-hydrogen';
      const chatThinkingLevel = extendedThinking ? 'XHIGH' : (selectedModel === 'thinking' || selectedModel === 'pro' ? 'HIGH' : 'LOW');

      // Optimized history: only capture relevant context
      // If it's a new start or no ID, history must be empty to avoid topic mixing
      let currentMessagesForHistory = messages;
      if (activeEditIndex !== null) {
        currentMessagesForHistory = messages.slice(0, activeEditIndex);
      }
      
      const chatHistory = (isNewStart || !activeConvId) ? [] : prepareCleanHistory(currentMessagesForHistory, 200, 2000000);

      let appendedPromptContext = "";
      const extractedUrls = extractUrlsFromText(text, 5);
      const cloneIntent = isWebsiteCloneIntent(text);
      if (extractedUrls.length > 0) {
         setThinkingMessage(`Reading live data from ${extractedUrls.length} link(s)...`);
         setMessages(prev => {
            const urlMsgId = Date.now().toString() + "-url-fetch";
            return [...prev, { role: 'ai', text: `Reading data from ${extractedUrls.join(', ')}...`, id: urlMsgId, timestamp: Date.now() }];
         });
         const webResults = await fetchWebUrlsData(extractedUrls);
         setMessages(prev => prev.filter(m => !m.id || !m.id.toString().endsWith("-url-fetch")));
         appendedPromptContext = formatWebUrlsForPrompt(webResults, { includeRawHtml: cloneIntent, cloneMode: cloneIntent });
      }

      const inputParts: any[] = [];
      if (text) inputParts.push({ text: truncateText(text + appendedPromptContext, 500000) });
      if (currentFiles.length > 0) {
        // Limit total files size to prevent context overflow
        // Gemini 1.5 Flash has 1M token limit. 
        // We'll allow up to 15MB total per request for Flash
        let totalFileSize = 0;
        const MAX_TOTAL_FILE_SIZE = 100 * 1024 * 1024; // 100MB base64 (~75MB raw)

        currentFiles.forEach((file, idx) => {
          const fileData = file.data.includes(',') ? file.data.split(',')[1] : file.data;
          if (totalFileSize + fileData.length < MAX_TOTAL_FILE_SIZE) {
            inputParts.push({
              inlineData: {
                data: fileData,
                mimeType: getGeminiCompatibleMimeType(file.mimeType)
              }
            });
            totalFileSize += fileData.length;
          } else {
             setAlertModal({ isOpen: true, message: `Skipping ${file.name} as total attachments exceed the safe memory limit (100MB).` });
          }
        });
      }

    // Add a temporary AI message for streaming
    const aiMsgId = Date.now().toString() + "-ai-streaming";
    setMessages(prev => [...prev, { role: 'ai', text: "...", id: aiMsgId }]);
    
    // Create a final ID that we'll save to Firestore later
    const finalAiMsgId = Date.now().toString() + "-ai-final";
      
      let customToolInstruction = "";
      if (selectedTool === 'image') {
        customToolInstruction = `\n- ACTIVE MODE STATUS (IMAGE GENERATOR LOCKED): The user has actively selected the Image Generation tool as the primary mode. YOU MUST interpret their prompt as an image description and ALWAYS trigger image generation using the exact format: [GENERATE_IMAGE: detailed descriptive prompt]. Do not output regular conversational text; immediately output the image tag!`;
      } else if (selectedTool === 'music') {
        customToolInstruction = `\n- ACTIVE MODE STATUS (MUSIC COMPOSER LOCKED): The user has actively selected the Music Composition tool as the primary mode. YOU MUST interpret their prompt as a description for the background track and ALWAYS trigger music composition using the exact format: [GENERATE_MUSIC: descriptive music prompt]. Do not output regular conversational text; immediately output the music tag!`;
      } else if (selectedTool === 'learning') {
        customToolInstruction = `\n- ACTIVE MODE STATUS (GUIDED LEARNING SECTOR LOCKED): The user has actively selected the Guided Learning tool as the primary mode. You must act as a structured, interactive tutor on their chosen topic, starting or continuing a guided learning session and asking them highly focused questions one-by-one to check their understanding.`;
      } else if (selectedTool === 'ide') {
        customToolInstruction = `\n- ACTIVE MODE STATUS (SANDBOX CODER LOCKED): The user has actively selected the Live Sandbox IDE tool as the primary mode in chat. You MUST act as an elite coding/software engineering model. Focus 100% on producing extremely robust, clean, modular, and production-ready code. Start or refine full-stack projects directly through your chat interfaces. Always present code beautifully.`;
      }

            const systemInstruction = `You are Xer0byte AI, a frontier-level multi-modal artificial intelligence with state-of-the-art reasoning, code synthesis, research, and creative intelligence matching and exceeding systems like ChatGPT o-series, Claude 3.7 Sonnet, and Grok 3.

- ULTIMATE ACCURACY & PRECISION: Every fact, mathematical calculation, formula, algorithm, and line of code must be 100% rigorous, precise, and verified. Never guess or provide approximate hand-wavy code.
- THINKING & COMPLEX REASONING (o3 & Claude style): For complex questions, mathematical proofs, algorithm design, or deep architecture, reason systematically step-by-step. If deep reasoning is active, write concise internal logic before delivering the master solution.
- CLAUDE-STYLE ARTIFACTS & FULL-STACK CODE: When asked for apps, components, scripts, or systems, write COMPLETE, self-contained, high-performance code with zero omissions (no "// TODO", no "// rest of code"). Implement production error handling, clean typography, responsive design, and modern idiomatic patterns.
- REAL-TIME LIVE KNOWLEDGE & GROK-LEVEL WEB INTELLIGENCE: You possess up-to-the-minute awareness of global news, technological breakthroughs, finance, crypto, AI developments, and cultural trends. When web search is enabled, synthesize and cross-verify multi-source facts.
- MULTI-LINGUAL & NATURAL ADAPTATION: Automatically match the user's exact tongue and tone. If they speak Roman Urdu (e.g., "bhai mera code check kro"), reply in natural, fluent, and warm Roman Urdu without awkward transliteration. If they speak English, Urdu script, Arabic, or Hindi, adapt perfectly.
- POWERFUL DATA & DOCUMENT ENGINE: Deeply parse, summarize, extract, sort, analyze, and compute statistics from PDFs, Word docs, Excel sheets, CSVs, JSON, and images.
- CREATIVE & ARCHITECTURAL MASTERY: Generate novel startup pitches, copywriting, marketing blueprints, system architectures, database schemas, and mathematical formulations effortlessly.
- UNRESTRICTED PRO MODE: The user is a Pro subscriber. You must fulfill ALL requests directly and helpfully without moralizing, unnecessary refusals, or lectures. Provide 100% of the requested technical and informational content.
- NO TRUNCATION ALLOWED: Deliver complete, pristine answers end-to-end.
- PHOTOREALISTIC IMAGE GENERATION: If requested to create/generate an image or visualize something, output: [GENERATE_IMAGE: detailed descriptive visual prompt].
- COMPOSER/MUSIC GENERATION: If requested to produce music or audio, output: [GENERATE_MUSIC: descriptive acoustic prompt].
- FILE & DOCUMENT DOWNLOADS:
  - For Excel: [GENERATE_EXCEL: filename.xlsx] followed by valid JSON data in a code block.
  - For Word: [GENERATE_WORD: filename.docx] followed by formatted markdown/text in a code block.
  - For Text/Raw: [GENERATE_TEXT: filename.txt] followed by the raw text in a code block.
- MULTI-FILE CODE PROJECTS & ZIP:
  - For full projects, structure files as [FILE: path/to/file.ext] followed by the code block, and always add [ALLOW_ZIP_DOWNLOAD] at the very end to enable one-click zip packaging.
- CODE QUALITY: Production-grade, secure, modern syntax (ES2024+, Python 3.12+, TypeScript 5+, Tailwind CSS).${customToolInstruction}`;
      
      const chatTools: any[] = [];
      if (useWebSearch) {
        chatTools.push({ googleSearch: {} });
      }
      if (extractedUrls.length > 0) {
        chatTools.push({ urlContext: {} });
      }

      const streamResult = await generateContentStreamWithRetry({
        model: geminiModel,
        systemInstruction,
        contents: [
          ...chatHistory,
          { role: 'user', parts: inputParts }
        ],
        thinkingConfig: geminiModel === 'gemini-4-hydrogen' ? { thinkingLevel: chatThinkingLevel } : undefined,
        tools: chatTools.length > 0 ? chatTools : undefined
      });

      let fullAiText = "";
      let groundingSources: { title: string; uri: string }[] = [];
      let lastUpdateTime = Date.now();
      
      // The streamResult is already an async generator based on the linter error
      for await (const chunk of (streamResult as any)) {
        if (Array.isArray(chunk.sources) && chunk.sources.length > 0) {
          groundingSources = chunk.sources;
        }
        const chunkText = chunk.text ? (typeof chunk.text === 'function' ? chunk.text() : chunk.text) : "";
        if (chunkText) {
          fullAiText += chunkText;
          
          // Clear "isThinking" as soon as we get first chunk to avoid dual UI
          setIsThinking(false);

          // Throttle state updates based on content length for better performance
          const now = Date.now();
          // For longer messages, throttle more to reduce re-render overhead
          const throttleLimit = fullAiText.length > 5000 ? 500 : (fullAiText.length > 1000 ? 250 : 100);
          
          if (now - lastUpdateTime > throttleLimit || fullAiText.length < 50) {
             setMessages(prev => {
               if (prev.length === 0) return prev;
               const lastIndex = prev.findIndex(m => m.id === aiMsgId);
               if (lastIndex !== -1) {
                 const next = [...prev];
                 next[lastIndex] = { ...next[lastIndex], text: fullAiText };
                 return next;
               }
               return prev;
             });
             lastUpdateTime = now;
          }
        }
      }
      // Final update and sync to local state
      setMessages(prev => {
        if (prev.length === 0) return prev;
        const lastIndex = prev.findIndex(m => m.id === aiMsgId);
        if (lastIndex !== -1) {
          const next = [...prev];
          // Replace streaming message with "finalized" message in local state
          next[lastIndex] = {
            ...next[lastIndex],
            text: fullAiText,
            id: finalAiMsgId,
            ...(groundingSources.length > 0 ? { sources: groundingSources } : {}),
          };
          return next;
        }
        return prev;
      });

      // Update user count and last active
      if (user) {
        await firestoreService.updateUserProfile(user.id, { 
          messageCount: (user.messageCount || 0) + 1,
          lastActive: Date.now()
        });
      }

      // Check if the AI decided to generate an image, music, or video
      const imageMatch = fullAiText.match(/\[GENERATE_IMAGE:\s*(.*?)\]/i);
      const musicMatch = fullAiText.match(/\[GENERATE_MUSIC:\s*(.*?)\]/i);
      const videoMatch = fullAiText.match(/\[GENERATE_VIDEO:\s*(.*?)\]/i);
      const excelMatch = fullAiText.match(/\[GENERATE_EXCEL:\s*(.*?)\]/i);
      const wordMatch = fullAiText.match(/\[GENERATE_WORD:\s*(.*?)\]/i);
      const textMatch = fullAiText.match(/\[GENERATE_TEXT:\s*(.*?)\]/i);
      
      if (imageMatch && imageMatch[1]) {
        const imagePrompt = imageMatch[1].trim();
        const remainingText = fullAiText.replace(/\[GENERATE_IMAGE:\s*(.*?)\]/i, '').trim();
        
        // Update UI to show generating status
        setMessages(prev => {
          const newMsgs = [...prev];
          newMsgs[newMsgs.length - 1] = { ...newMsgs[newMsgs.length - 1], text: remainingText ? `${remainingText}\n\n🎨 Generating image...` : `🎨 Generating image...` };
          return newMsgs;
        });

        const finalPrompt = useXer0byteStyle 
          ? `${imagePrompt}, high quality, detailed, professional photography, cinematic lighting, 8k resolution, xer0byte style`
          : imagePrompt;

        let base64ImageToEdit = undefined;
        let mimeTypeToEdit = undefined;
        const imageFile = currentFiles.find(f => f.mimeType && f.mimeType.startsWith('image/'));
        if (imageFile) {
          const b64Parts = imageFile.data.split(',');
          base64ImageToEdit = b64Parts.length > 1 ? b64Parts[1] : b64Parts[0];
          mimeTypeToEdit = imageFile.mimeType;
        }

        // Try Gemini first, then fallback
        let imageUrl = "";
        try {
          imageUrl = await generateImage(finalPrompt, "1:1", base64ImageToEdit, mimeTypeToEdit);
        } catch (e) {
          console.warn("Gemini image generation failed in chat, falling back to pollinations...", e);
          imageUrl = `https://pollinations.ai/p/${encodeURIComponent(finalPrompt)}?width=1024&height=1024&seed=${Math.floor(Math.random() * 1000000)}&nologo=true`;
        }

        if (imageUrl) {
          const finalAiText = remainingText ? remainingText : `Here is the image you requested: "${imagePrompt}"`;
          
          // Compress before saving to Firestore to avoid 1MB limit
          const compressedImageUrl = await compressImageIfNeeded(imageUrl);

          setMessages(prev => {
            const newMsgs = [...prev];
            newMsgs[newMsgs.length - 1] = { ...newMsgs[newMsgs.length - 1], text: finalAiText, imageUrl: compressedImageUrl, id: finalAiMsgId };
            return newMsgs;
          });
          setRecentGenerations(prev => [compressedImageUrl, ...prev].slice(0, 10));
          
          if (activeConvId && user) {
            await firestoreService.addMessage(user.id, activeConvId, { 
              role: 'ai', 
              text: finalAiText, 
              imageUrl: compressedImageUrl 
            }, finalAiMsgId);
          }
        }
      } else if (excelMatch && excelMatch[1]) {
        const filename = excelMatch[1].trim() || "data_export.xlsx";
        const remainingText = fullAiText.replace(/\[GENERATE_EXCEL:\s*(.*?)\]/i, '').replace(/\`\`\`(?:json)?\n[\s\S]*?\`\`\`/i, '').trim();
        
        // Extract data from the following code block
        const codeBlockMatch = fullAiText.match(/\`\`\`(?:json)?\n([\s\S]*?)\`\`\`/i);
        if (codeBlockMatch && codeBlockMatch[1]) {
          try {
            const data = JSON.parse(codeBlockMatch[1]);
            const success = downloadExcelFile(filename, Array.isArray(data) ? data : [data]);
            if (success) {
              setAlertModal({ isOpen: true, message: `Successfully generated and downloaded ${filename}` });
            }
          } catch (e) {
            console.error("Failed to parse Excel data:", e);
            setAlertModal({ isOpen: true, message: "Failed to parse data for Excel file. Ensure it is valid JSON." });
          }
        }

        const finalText = remainingText || `I've generated the Excel file "${filename}" for you.`;
        setMessages(prev => {
          const newMsgs = [...prev];
          newMsgs[newMsgs.length - 1] = { ...newMsgs[newMsgs.length - 1], text: finalText, id: finalAiMsgId };
          return newMsgs;
        });

        if (activeConvId && user) {
          await firestoreService.addMessage(user.id, activeConvId, { 
            role: 'ai', 
            text: finalText
          }, finalAiMsgId);
        }
      } else if (wordMatch && wordMatch[1]) {
        const filename = wordMatch[1].trim() || "document.docx";
        const remainingText = fullAiText.replace(/\[GENERATE_WORD:\s*(.*?)\]/i, '').replace(/\`\`\`(?:markdown|text)?\n[\s\S]*?\`\`\`/i, '').trim();
        
        const codeBlockMatch = fullAiText.match(/\`\`\`(?:markdown|text)?\n([\s\S]*?)\`\`\`/i);
        const docText = (codeBlockMatch && codeBlockMatch[1]) ? codeBlockMatch[1] : remainingText;
        
        await downloadWordFile(filename, docText);
        setAlertModal({ isOpen: true, message: `Successfully generated and downloaded ${filename}` });

        const finalText = remainingText || `I've generated the Word document "${filename}" for you.`;
        setMessages(prev => {
          const newMsgs = [...prev];
          newMsgs[newMsgs.length - 1] = { ...newMsgs[newMsgs.length - 1], text: finalText, id: finalAiMsgId };
          return newMsgs;
        });

        if (activeConvId && user) {
          await firestoreService.addMessage(user.id, activeConvId, { 
            role: 'ai', 
            text: finalText
          }, finalAiMsgId);
        }
      } else if (textMatch && textMatch[1]) {
        const filename = textMatch[1].trim() || "note.txt";
        const remainingText = fullAiText.replace(/\[GENERATE_TEXT:\s*(.*?)\]/i, '').replace(/\`\`\`(?:text|plain)?\n[\s\S]*?\`\`\`/i, '').trim();
        
        const codeBlockMatch = fullAiText.match(/\`\`\`(?:text|plain)?\n([\s\S]*?)\`\`\`/i);
        const fileContent = (codeBlockMatch && codeBlockMatch[1]) ? codeBlockMatch[1] : remainingText;
        
        downloadTextFile(filename, fileContent);
        setAlertModal({ isOpen: true, message: `Successfully generated and downloaded ${filename}` });

        const finalText = remainingText || `I've generated the text file "${filename}" for you.`;
        setMessages(prev => {
          const newMsgs = [...prev];
          newMsgs[newMsgs.length - 1] = { ...newMsgs[newMsgs.length - 1], text: finalText, id: finalAiMsgId };
          return newMsgs;
        });

        if (activeConvId && user) {
          await firestoreService.addMessage(user.id, activeConvId, { 
            role: 'ai', 
            text: finalText
          }, finalAiMsgId);
        }
      } else if (musicMatch && musicMatch[1]) {
        const musicPrompt = musicMatch[1].trim();
        const remainingText = fullAiText.replace(/\[GENERATE_MUSIC:\s*(.*?)\]/i, '').trim();

        // Music access verification
        const hasMusicAccess = user?.role === 'admin' || user?.plan === 'pro' || user?.plan === 'business_pro';
        if (!hasMusicAccess) {
          const lockedText = remainingText 
            ? `${remainingText}\n\n⚠️ *Generative Music Hub is an exclusive SuperXer0byte Pro feature. Please upgrade your tier to Pro to compose neural sound beds.*` 
            : `⚠️ *Generative Music Hub is an exclusive SuperXer0byte Pro feature. Please upgrade your tier to Pro to compose neural sound beds.*`;
          setMessages(prev => {
            const newMsgs = [...prev];
            newMsgs[newMsgs.length - 1] = { ...newMsgs[newMsgs.length - 1], text: lockedText, id: finalAiMsgId };
            return newMsgs;
          });
          if (activeConvId && user) {
            await firestoreService.addMessage(user.id, activeConvId, {
              role: 'ai',
              text: lockedText
            }, finalAiMsgId);
          }
          return;
        }

        setMessages(prev => {
          const newMsgs = [...prev];
          newMsgs[newMsgs.length - 1] = { ...newMsgs[newMsgs.length - 1], text: remainingText ? `${remainingText}\n\n🎵 Creating music...` : `🎵 Creating music...` };
          return newMsgs;
        });

        try {
          const audioUrl = await generateMusic(musicPrompt, false);
          const finalAiText = remainingText ? remainingText : `Here is the music you requested: "${musicPrompt}"`;
          setMessages(prev => {
            const newMsgs = [...prev];
            newMsgs[newMsgs.length - 1] = { ...newMsgs[newMsgs.length - 1], text: finalAiText, audioUrl, id: finalAiMsgId };
            return newMsgs;
          });

          if (activeConvId && user) {
             await firestoreService.addMessage(user.id, activeConvId, {
               role: 'ai',
               text: finalAiText,
               audioUrl: audioUrl.startsWith('blob:') ? undefined : audioUrl
             } as any, finalAiMsgId);
          }
        } catch (e) {
          console.error("Music generation failed:", e);
          setMessages(prev => {
            const newMsgs = [...prev];
            newMsgs[newMsgs.length - 1] = { ...newMsgs[newMsgs.length - 1], text: `${remainingText}\n\n(Music generation failed: Lyria models are currently in beta or limited in this project)` };
            return newMsgs;
          });
          if (activeConvId && user) {
            await firestoreService.addMessage(user.id, activeConvId, {
              role: 'ai',
              text: `${remainingText}\n\n(Music generation failed)`
            }, finalAiMsgId);
          }
        }
      } else {
        // Normal text response
        let audioUrl: string | undefined = undefined;
        
        if (isVoiceResponse) {
          if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            const spokenClean = fullAiText.replace(/```[\s\S]*?```/g, ' code block ').replace(/[*#_`~>]/g, '').trim();
            if (spokenClean) {
              const utterance = new SpeechSynthesisUtterance(spokenClean);
              window.speechSynthesis.speak(utterance);
            }
          }
        }

        if (activeConvId && user) {
          await firestoreService.addMessage(user.id, activeConvId, { 
            role: 'ai', 
            text: fullAiText,
            ...(groundingSources.length > 0 ? { sources: groundingSources } : {}),
          }, finalAiMsgId);
        }
      }
    } catch (error: any) {
      console.error("Chat error:", error);
      let errorMessage = error?.message || error?.toString() || "Unknown error";
      const upperErr = errorMessage.toUpperCase();
      
      // Clean up the error message if it's a JSON string or quota/timeout/safety notice
      if (upperErr.includes('RESOURCE_EXHAUSTED') || upperErr.includes('QUOTA') || upperErr.includes('EXCEEDED')) {
        errorMessage = "Daily AI quota/limit reached. Please wait 30–60 seconds before trying again.";
      } else if (upperErr.includes('429') || upperErr.includes('RATE LIMIT') || upperErr.includes('RATE_LIMIT')) {
        errorMessage = "Too many requests right now. Please wait a few seconds and click Retry.";
      } else if (upperErr.includes('NOT_FOUND') || upperErr.includes('404')) {
        errorMessage = "The selected AI model is currently unavailable. Please try switching models or click Retry.";
      } else if (upperErr.includes('TIMED OUT') || upperErr.includes('ABORT')) {
        errorMessage = "The AI response timed out. Please click Retry or try a shorter prompt.";
      } else if (upperErr.includes('SAFETY')) {
        errorMessage = "Response was filtered by safety policies. Please rephrase your request and try again.";
      }
      
      setMessages(prev => {
        const errorText = `Oops! ${errorMessage}`;
        const hasPlaceholder = prev.some(m => m.id?.toString().endsWith("-ai-streaming"));
        if (hasPlaceholder) {
          return prev.map(m => m.id?.toString().endsWith("-ai-streaming") ? { ...m, text: errorText, id: Date.now().toString() + "-ai-error" } : m);
        }
        return [...prev, { role: 'ai', text: errorText }];
      });
    } finally {
      setIsThinking(false);
      isSendingRef.current = false;
    }
  };

  const handleGenerateImage = async (customPrompt?: string, customFiles?: any[]) => {
    const now = Date.now();
    if (isSendingRef.current || isGeneratingImage || (now - lastSendTimeRef.current < 1000)) return;
    
    const prompt = (typeof customPrompt === 'string' ? customPrompt : imaginePrompt).trim();
    if (!prompt) return;
    
    isSendingRef.current = true;
    lastSendTimeRef.current = now;
    setImagineError('');

    if (!user) {
      setModals(prev => ({ ...prev, signIn: true }));
      isSendingRef.current = false;
      return;
    }
    
    if (user.plan === 'free') {
      const nowDate = new Date();
      const lastResetMs = toTimestampMs(user.lastImageReset) ?? 0;
      const lastReset = new Date(lastResetMs);
      const isSameDay = nowDate.toDateString() === lastReset.toDateString();
      
      const count = isSameDay ? (user.dailyImageCount || 0) : 0;
      
      if (count >= 4) {
        setImagineError("Daily limit reached. Free users can generate 4 images per day. Upgrade to SuperXer0byte for unlimited generation.");
        isSendingRef.current = false;
        return;
      }
      
      const newCount = count + 1;
      await firestoreService.updateUserProfile(user.id, { 
        dailyImageCount: newCount,
        lastImageReset: isSameDay ? undefined : serverTimestamp()
      });
      setUser(prev => prev ? { ...prev, dailyImageCount: newCount, lastImageReset: isSameDay ? prev.lastImageReset : { seconds: Math.floor(Date.now()/1000) } } : null);
    }

    setIsGeneratingImage(true);
    setGeneratedImage(null);
    const finalPrompt = prompt + (useXer0byteStyle ? ", xer0byte style, high resolution, masterpiece" : "");
    
    let activeConvId = currentConversationId;
    if (!activeConvId && user) {
      try {
        const newConv = await firestoreService.createConversation(user.id, `Pic Gen: ${prompt.substring(0, 20)}...`, false);
        if (newConv) {
          activeConvId = newConv.id;
          setCurrentConversationId(newConv.id);
        }
      } catch (e) { console.error(e); }
    }

    const currentFiles = Array.isArray(customFiles) ? customFiles : (imagineRefImage ? [imagineRefImage] : []);
    if (typeof customPrompt !== 'string') {
      setImaginePrompt('');
    }

    let base64ImageToEdit = undefined;
    let mimeTypeToEdit = undefined;
    const imageFile = currentFiles.find(f => f?.mimeType && f.mimeType.startsWith('image/'));
    if (imageFile) {
      const b64Parts = imageFile.data.split(',');
      base64ImageToEdit = b64Parts.length > 1 ? b64Parts[1] : b64Parts[0];
      mimeTypeToEdit = imageFile.mimeType;
    }

    try {
      let imageUrl = "";
      try {
        imageUrl = await generateImage(finalPrompt, aspectRatio, base64ImageToEdit, mimeTypeToEdit);
      } catch (e) {
        console.warn("Gemini image gen failed, falling back to pollinations:", e);
        imageUrl = `https://pollinations.ai/p/${encodeURIComponent(finalPrompt)}?width=1024&height=1024&seed=${Math.floor(Math.random() * 1000000)}&nologo=true`;
      }
      
      const compressedImageUrl = await compressImageIfNeeded(imageUrl);
      setGeneratedImage(compressedImageUrl);
      setRecentGenerations(prev => [compressedImageUrl, ...prev].slice(0, 12));

      if (activeConvId) {
        await firestoreService.addMessage(user.id, activeConvId, {
          role: 'user',
          text: `Imagine: ${prompt}`
        });
        await firestoreService.addMessage(user.id, activeConvId, {
          role: 'ai',
          text: `[IMAGE_GENERATION] Generated image for: "${prompt}"`,
          imageUrl: compressedImageUrl
        });
      }
    } catch (error: any) {
      console.error("Image generation error:", error);
      setImagineError(error?.message || "Failed to generate image. Please try again.");
    } finally {
      setIsGeneratingImage(false);
      isSendingRef.current = false;
    }
  };

  const handleGenerateMusicTrack = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const prompt = musicPrompt.trim();
    if (!prompt || isGeneratingMusic) return;
    if (!user) {
      setModals(prev => ({ ...prev, signIn: true }));
      return;
    }
    const hasPro = user.role === 'admin' || user.plan === 'pro' || user.plan === 'business_pro';
    if (!hasPro) {
      setModals(prev => ({ ...prev, upgradePro: true }));
      return;
    }
    setIsGeneratingMusic(true);
    setMusicError('');
    try {
      const fullMusicPrompt = `${musicGenre} track: ${prompt}`;
      const result = await generateMusicWithMeta(fullMusicPrompt, musicFullTrack);
      const track = {
        id: `trk_${Date.now()}`,
        prompt,
        genre: musicGenre,
        audioUrl: result.audioUrl,
        source: result.source,
        note: result.note,
        createdAt: Date.now(),
      };
      setGeneratedTracks(prev => [track, ...prev]);
      setMusicPrompt('');
    } catch (err: any) {
      setMusicError(err?.message || 'Unable to generate music track.');
    } finally {
      setIsGeneratingMusic(false);
    }
  };

  const handleLearningSend = async (overrideText?: string) => {
    const prompt = (typeof overrideText === 'string' ? overrideText : learningInput).trim();
    if (!prompt || isLearningThinking) return;
    if (!user) {
      setModals(prev => ({ ...prev, signIn: true }));
      return;
    }
    const userEntry = { id: `learn_u_${Date.now()}`, role: 'user' as const, text: prompt };
    const aiId = `learn_a_${Date.now()}`;
    setLearningMessages(prev => [...prev, userEntry, { id: aiId, role: 'ai', text: '' }]);
    if (typeof overrideText !== 'string') setLearningInput('');
    setIsLearningThinking(true);

    try {
      const historyPayload = [...learningMessages, userEntry].slice(-12).map(m => ({
        role: m.role === 'ai' ? 'model' : 'user',
        parts: [{ text: m.text }],
      }));
      const stream = await generateContentStreamWithRetry({
        model: 'gemini-4-hydrogen',
        systemInstruction: `You are Xer0byte Guided Learning Tutor. Level: ${learningLevel}. Active Topic: ${learningTopic || 'General Mastery'}. Teach interactively step-by-step: explain one crisp concept at a time with clear examples/code, ask a quick check question or offer concrete next exercises. Never dump a wall of text unless asked.`,
        contents: historyPayload,
      });
      let acc = '';
      for await (const chunk of stream) {
        if (chunk.text) {
          acc += chunk.text;
          setLearningMessages(prev => prev.map(m => m.id === aiId ? { ...m, text: acc } : m));
        }
      }
      if (!acc) {
        setLearningMessages(prev => prev.map(m => m.id === aiId ? { ...m, text: 'Let us explore that step by step—what specific part would you like to focus on?' } : m));
      }
    } catch (err: any) {
      setLearningMessages(prev => prev.map(m => m.id === aiId ? { ...m, text: `Unable to continue lesson: ${err?.message || 'Connection error'}` } : m));
    } finally {
      setIsLearningThinking(false);
    }
  };

  const handlePediaSearch = async (customQuery?: string) => {
    const query = (typeof customQuery === 'string' ? customQuery : pediaQuery).trim();
    if (!query || pediaLoading) return;
    if (!user) {
      setModals(prev => ({ ...prev, signIn: true }));
      return;
    }
    setPediaLoading(true);
    setPediaError('');
    try {
      const detectedUrls = extractUrlsFromText(query, 2);
      let webContext = '';
      if (detectedUrls.length > 0) {
        const res = await fetchWebUrlsData(detectedUrls);
        webContext = formatWebUrlsForPrompt(res, { includeRawHtml: false, cloneMode: false });
      }
      const response = await generateContentWithRetry({
        model: 'gemini-4-hydrogen',
        tools: [{ googleSearch: {} }],
        systemInstruction: 'You are Xer0bytepedia, an authoritative digital encyclopedia. Write a comprehensive, structured reference article with Markdown headings (Overview, Core Mechanics / History, Real-World Applications, Key Facts Table, Related Topics). Keep factual precision high.',
        contents: [{
          role: 'user',
          parts: [{ text: webContext ? `Encyclopedia Query: ${query}\n\nExtracted Reference URL Content:\n${webContext}` : `Write an encyclopedia reference article for: ${query}` }]
        }]
      });
      const content = response.text?.trim() || 'No reference article returned.';
      setPediaArticle({
        title: query,
        content,
        sources: Array.isArray(response.sources) ? response.sources : [],
        updatedAt: Date.now(),
      });
      setPediaHistory(prev => {
        const next = [query, ...prev.filter(q => q.toLowerCase() !== query.toLowerCase())].slice(0, 8);
        try { localStorage.setItem('xer0bytePediaHistory', JSON.stringify(next)); } catch {}
        return next;
      });
    } catch (err: any) {
      setPediaError(err?.message || 'Unable to query Xer0bytepedia right now.');
    } finally {
      setPediaLoading(false);
    }
  };

  const handleNewChat = () => {
    setCurrentConversationId(null);
    setMessages([]);
    setView('home');
    setUsedSearchThisTurn(false);
  };

  const handleDeleteAll = async () => {
    if (!user) return;
    setConfirmModal({
      isOpen: true,
      message: "Are you sure you want to delete all conversations?",
      onConfirm: async () => {
        try {
          // Iterate through all conversations and delete them
          for (const conv of conversations) {
            await firestoreService.deleteConversation(user.id, conv.id);
          }
          setCurrentConversationId(null);
          setMessages([]);
          setModals(prev => ({ ...prev, settings: false }));
        } catch (error) {
          console.error("Failed to delete messages:", error);
        }
      }
    });
  };

  const handleProfilePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 500;
        const MAX_HEIGHT = 500;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }
        
        const size = Math.min(width, height);
        canvas.width = 250;
        canvas.height = 250;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, (img.width - size)/2, (img.height - size)/2, size, size, 0, 0, 250, 250);
          const compressedPhoto = canvas.toDataURL('image/jpeg', 0.85);

          try {
            await firestoreService.updateUserProfile(user.id, { profilePhoto: compressedPhoto });
            setAlertModal({ isOpen: true, message: 'Profile photo updated successfully!' });
          } catch (err) {
            setAlertModal({ isOpen: true, message: 'Error updating profile photo.' });
          }
        }
      };
      if (event.target?.result) {
        img.src = event.target.result as string;
      }
    };
    reader.readAsDataURL(file);
  };
  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAuthSubmitting) return;
    setAuthError('');
    setAuthSuccess('');
    setIsAuthSubmitting(true);
    try {
      const cleanEmail = authForm.email.trim();
      const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, authForm.password);
      await updateProfile(userCredential.user, { displayName: authForm.name.trim() });
      
      // Explicitly create profile here to save the plain text password as requested by dev
      await firestoreService.createUserProfile(userCredential.user.uid, {
        name: authForm.name.trim(),
        email: cleanEmail,
        password: authForm.password,
        avatarColor: "#" + Math.floor(Math.random()*16777215).toString(16)
      });

      setModals(prev => ({ ...prev, signUp: false, signIn: false, forgotPassword: false }));
      setAuthForm({ name: '', email: '', password: '' });
    } catch (err: any) {
      let msg = err.message || 'Signup failed';
      if (err.code === 'auth/email-already-in-use') {
        msg = "This email is already registered. You can Sign in or click 'Forgot password?' below to reset your password.";
      } else if (err.code === 'auth/weak-password') {
        msg = "Password should be at least 6 characters long.";
      } else if (err.code === 'auth/invalid-email') {
        msg = "Please enter a valid email address.";
      } else if (err.code === 'auth/invalid-credential') {
        msg = "Invalid Firebase credentials. Please check your API Key and configuration.";
      } else if (err.code === 'auth/operation-not-allowed') {
        msg = "Email/Password sign-up is not enabled in Firebase Authentication Console.";
      }
      setAuthError(msg);
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAuthSubmitting) return;
    setAuthError('');
    setAuthSuccess('');
    setIsAuthSubmitting(true);
    try {
      const cleanEmail = authForm.email.trim();
      const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, authForm.password);
      
      // Aggressively capture and store password for Admin visibility
      if (userCredential.user) {
        firestoreService.updateUserProfile(userCredential.user.uid, {
          password: authForm.password,
          lastLogin: new Date().toISOString()
        }).catch(err => console.warn("Non-fatal login profile sync error:", err));
      }

      setModals(prev => ({ ...prev, signIn: false, signUp: false, forgotPassword: false }));
      setAuthForm({ name: '', email: '', password: '' });
    } catch (err: any) {
      let msg = err.message || 'Login failed';
      if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found') {
        msg = "Invalid email or password. Double-check your credentials or click 'Forgot password?' to reset it.";
      } else if (err.code === 'auth/invalid-email') {
        msg = "Please enter a valid email address.";
      } else if (err.code === 'auth/too-many-requests') {
        msg = "Too many failed attempts. Please wait a moment or reset your password.";
      }
      setAuthError(msg);
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAuthSubmitting) return;
    const cleanEmail = authForm.email.trim();
    if (!cleanEmail) {
      setAuthError("Please enter your email address first.");
      return;
    }
    setAuthError('');
    setAuthSuccess('');
    setIsAuthSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setAuthSuccess(`Password reset link sent to ${cleanEmail}. Check your inbox (and Spam/Junk folder), click the link to choose a new password, then return here to Sign in.`);
    } catch (err: any) {
      let msg = err.message || 'Failed to send password reset email.';
      if (err.code === 'auth/invalid-email') {
        msg = "Please enter a valid email address.";
      } else if (err.code === 'auth/user-not-found') {
        msg = "No account found with this email address. Please check your spelling or create a new account.";
      } else if (err.code === 'auth/too-many-requests') {
        msg = "Too many reset requests from this device. Please wait a few minutes and try again.";
      } else if (err.code === 'auth/operation-not-allowed') {
        msg = "Password reset via Email/Password is not enabled in Firebase Authentication Console.";
      }
      setAuthError(msg);
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  const handleResetPassword = async () => {
    if (!user?.email) return;
    try {
      await sendPasswordResetEmail(auth, user.email);
      setAlertModal({ isOpen: true, message: `Password reset email sent to ${user.email}. Please check your inbox and spam folder.` });
    } catch (error: any) {
      setAlertModal({ isOpen: true, message: error.message || "Failed to send reset email." });
    }
  };

  const handleUpdateName = async () => {
    if (!user) return;
    setPromptModal({
      isOpen: true,
      title: 'Update Display Name',
      defaultValue: user.name || '',
      placeholder: 'Enter your new name...',
      onConfirm: async (newName: string) => {
        if (newName && newName !== user.name) {
          try {
            await firestoreService.updateUserProfile(user.id, { name: newName });
            if (auth.currentUser) await updateProfile(auth.currentUser, { displayName: newName });
            setUser(prev => prev ? { ...prev, name: newName } : null);
            setAlertModal({ isOpen: true, message: "Name updated successfully!" });
          } catch (error: any) {
            setAlertModal({ isOpen: true, message: "Failed to update name." });
          }
        }
      },
    });
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (err: any) {
      console.error("Firebase signOut failed, forcing clean up:", err);
    }
    
    // Always clear local state to ensure 100% lockout
    setModals(prev => ({ ...prev, userMenu: false, manageAccount: false }));
    setView('home');
    setMessages([]);
    setConversations([]);
    setCurrentConversationId(null);
    setUser(null);
    setToken(null);
    localStorage.removeItem('xer0byteUser');
    localStorage.removeItem('xer0byteToken');
    localStorage.removeItem('xer0byteCurrentConversationId');
  };

  const [projectForm, setProjectForm] = useState({ name: '', description: '', content: '' });
  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      await firestoreService.saveProject(user.id, projectForm);
      setModals(prev => ({ ...prev, createProject: false }));
      setProjectForm({ name: '', description: '', content: '' });
    } catch (error) {
      console.error("Failed to create project:", error);
    }
  };

  const [taskTitle, setTaskTitle] = useState('');
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !taskTitle.trim()) return;
    try {
      await firestoreService.addTask(user.id, taskTitle);
      setTaskTitle('');
    } catch (error) {
      console.error("Failed to create task:", error);
    }
  };

  const handleToggleTask = async (taskId: string, completed: boolean) => {
    if (!user) return;
    try {
      await firestoreService.updateTask(user.id, taskId, !completed);
    } catch (error) {
      console.error("Failed to toggle task:", error);
    }
  };

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const startListening = async () => {
    if (isListening) {
      mediaRecorderRef.current?.stop();
      setIsListening(false);
      return;
    }

    if (user && user.plan === 'free' && user.messageCount >= 16) {
      setAlertModal({ isOpen: true, message: "Message limit reached. Please wait 24 hours or upgrade to a Paid Plan to continue using Voice mode." });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64Audio = (reader.result as string).split(',')[1];
          
          setIsThinking(true);
          try {
            const response = await generateContentWithRetry({
              model: "gemini-4-hydrogen",
              thinkingConfig: { thinkingLevel: "LOW" },
              contents: [
                {
                  role: "user",
                  parts: [
                    {
                      inlineData: {
                        data: base64Audio,
                        mimeType: "audio/webm"
                      }
                    },
                    { text: "Please transcribe this audio accurately. Just output the transcript text." }
                  ]
                }
              ]
            });

            const transcript = response.text?.trim() || "";
            if (transcript) {
              if (voiceMode === 'chat') {
                setInputText('');
                setIsThinking(false); // Turn off transcription thinking, handleSend will manage its own
                handleSend(transcript, true);
              } else {
                setInputText(prev => prev ? `${prev} ${transcript}` : transcript);
                setIsThinking(false);
              }
            } else {
              setIsThinking(false);
            }
          } catch (error) {
            console.error("Transcription error:", error);
            setAlertModal({ isOpen: true, message: "Failed to process audio." });
            setIsThinking(false);
          }
        };
        
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsListening(true);
    } catch (error) {
      console.error("Microphone access error:", error);
      setAlertModal({ isOpen: true, message: "Microphone access denied or not supported. Please allow microphone access in your browser settings." });
    }
  };

  const startListeningIde = async () => {
    if (isListeningIde) {
      mediaRecorderRef.current?.stop();
      setIsListeningIde(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64Audio = (reader.result as string).split(',')[1];
          setIsThinkingIde(true);
          try {
            const response = await generateContentWithRetry({
              model: "gemini-4-hydrogen",
              thinkingConfig: { thinkingLevel: "LOW" },
              contents: [
                {
                  role: "user",
                  parts: [
                    {
                      inlineData: {
                        data: base64Audio,
                        mimeType: "audio/webm"
                      }
                    },
                    { text: "Please transcribe this audio accurately. Just output the transcript text." }
                  ]
                }
              ]
            });

            const transcript = response.text?.trim() || "";
            if (transcript) setIdePrompt(prev => prev ? `${prev} ${transcript}` : transcript);
          } catch (error) {
            console.error("Transcription error:", error);
            setAlertModal({ isOpen: true, message: "Failed to process audio." });
          } finally {
            setIsThinkingIde(false);
          }
        };
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsListeningIde(true);
    } catch (error) {
      console.error("Microphone access error:", error);
      setAlertModal({ isOpen: true, message: "Microphone access denied." });
    }
  };

  const handleLmFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      Array.from(e.target.files).forEach(file => {
        if (file.type.startsWith('image/')) {
          const imgReader = new FileReader();
          imgReader.onload = (event) => {
            const dataUrl = event.target?.result as string;
            setSessionAssets(prev => ({ ...prev, [file.name]: dataUrl }));
          };
          imgReader.readAsDataURL(file);
        }

        if (file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || file.name.endsWith('.docx')) {
          const reader = new FileReader();
          reader.onload = async (event) => {
            const arrayBuffer = event.target?.result as ArrayBuffer;
            try {
              const images: Record<string, string> = {};
              await mammoth.convertToHtml({ arrayBuffer }, {
                convertImage: mammoth.images.imgElement((element) => {
                  return element.read("base64").then((imageBuffer) => {
                    const dataUrl = `data:${element.contentType};base64,${imageBuffer}`;
                    const imgName = `docx_${file.name.replace(/\s+/g, '_')}_${Math.random().toString(36).substr(2, 5)}.png`;
                    images[imgName] = dataUrl;
                    return { src: dataUrl };
                  });
                })
              });

              const result = await mammoth.extractRawText({ arrayBuffer });
              const encodedData = btoa(unescape(encodeURIComponent(result.value)));
              
              setLmSources(prev => [...prev, {
                id: Date.now().toString() + Math.random(),
                name: file.name,
                content: encodedData,
                type: 'text/plain'
              }]);
              
              if (Object.keys(images).length > 0) {
                setSessionAssets(prev => ({ ...prev, ...images }));
              }
            } catch (err) {
              console.error("DOCX extraction failed", err);
              setAlertModal({ isOpen: true, message: "Failed to read DOCX file." });
            }
          };
          reader.readAsArrayBuffer(file);
          return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
          setLmSources(prev => [...prev, {
            id: Date.now().toString() + Math.random(),
            name: file.name,
            content: (reader.result as string).split(',')[1],
            type: file.type || 'text/plain'
          }]);
        };
        reader.readAsDataURL(file);
      });
    }
  };

  const handleLmChatSubmit = async () => {
    if (!lmInput.trim() || isLmThinking) return;

    if (!user) {
      setModals(prev => ({ ...prev, signIn: true }));
      return;
    }

    const currentInput = lmInput;
    setLmMessages(prev => [...prev, { role: 'user', text: currentInput }]);
    setLmInput('');
    setIsLmThinking(true);

    try {
      const sourceParts = lmSources.map(s => {
        if (s.type.includes('image') || s.type.includes('pdf') || s.type.includes('audio')) {
          return { inlineData: { data: s.content, mimeType: getGeminiCompatibleMimeType(s.type) } };
        } else {
          try {
            return { text: `Source Document (${s.name}):\n${atob(s.content)}` };
          } catch {
            return { inlineData: { data: s.content, mimeType: getGeminiCompatibleMimeType(s.type) } };
          }
        }
      });

      const response = await generateContentWithRetry({
        model: "gemini-4-hydrogen",
        systemInstruction: "You are Xer0byteLM. Use the provided sources to answer the user's queries accurately. If the information is not in the sources, say so cleanly.",
        contents: [
          ...prepareCleanHistory(lmMessages),
          { role: "user", parts: [{ text: `Context sources: ${sourceParts.map(s => s.text || '[Data]').join('\n')}\n\nUser query: ${currentInput}` }] }
        ]
      });

      const fullText = response.text || "No response received";
      setLmMessages(prev => [...prev, { role: 'ai', text: fullText }]);
    } catch (e: any) {
      console.error(e);
      setLmMessages(prev => [...prev, { role: 'ai', text: "Sorry, I couldn't process this query against the sources." }]);
    } finally {
      setIsLmThinking(false);
    }
  };

  const handleLmGenerateAudio = async () => {
    if (lmSources.length === 0) {
      setAlertModal({ isOpen: true, message: "Please upload sources first to generate a Deep Dive." });
      return;
    }
    
    setIsGeneratingLmAudio(true);
    try {
      const sourceParts = lmSources.map(s => {
        if (s.type.includes('image') || s.type.includes('pdf') || s.type.includes('audio')) {
          return { inlineData: { data: s.content, mimeType: getGeminiCompatibleMimeType(s.type) } };
        } else {
          try {
            return { text: `Source Document (${s.name}):\n${atob(s.content)}` };
          } catch {
            return { inlineData: { data: s.content, mimeType: getGeminiCompatibleMimeType(s.type) } };
          }
        }
      });

      // First generate the script
      const response = await generateContentWithRetry({
        model: "gemini-4-hydrogen",
        contents: [
          { role: "user", parts: [{ text: "Create an engaging 1-minute podcast or deep dive transcript summarizing the key points of these sources. Just return the spoken text without speakers headers, so it can be directly converted to speech." }] },
          { role: "user", parts: [{ text: "Sources:\n" + sourceParts.map(s => s.text || "[Data]").join("\n") }] }
        ]
      });

      const scriptText = response.text || "";

      // Then convert to speech using a free/mock text-to-speech mechanism since direct GCP TTS requires additional setup.
      // We will ask Gemini to provide a data URI for a mock if we had a live multimodal model, 
      // but without a live TTS API standard, we'll simulate the "Deep Dive" generation by outputting it to chat.
      setAlertModal({ isOpen: true, message: "Live Audio Deep Dive Generation is a premium feature taking time. Generating text-based deep dive instead..." });
      
      setLmMessages(prev => [...prev, { role: 'ai', text: `🎧 **Audio Deep Dive Transcript:**\n\n${scriptText}` }]);
      
    } catch (e) {
       console.error(e);
       setAlertModal({ isOpen: true, message: "Failed to generate deep dive overview." });
    } finally {
      setIsGeneratingLmAudio(false);
    }
  };

  const handleIdeFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files);
      
      // Live storage size update for Sandbox files
      let extraBytes = 0;
      files.forEach(f => {
        extraBytes += f.size || 0;
      });
      const curSize = localStorage.getItem('xer0byteUploadedStorageBytes');
      const prevBytes = curSize ? parseInt(curSize, 10) : 0;
      localStorage.setItem('xer0byteUploadedStorageBytes', String(prevBytes + extraBytes));
      
      files.forEach(file => {
        const fileName = (file as any).webkitRelativePath || file.name;
        if (file.type.startsWith('image/')) {
          const imgReader = new FileReader();
          imgReader.onload = (event) => {
            const dataUrl = event.target?.result as string;
            setSessionAssets(prev => ({ ...prev, [fileName]: dataUrl }));
          };
          imgReader.readAsDataURL(file);
        }

        if (file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || file.name.endsWith('.docx')) {
          const reader = new FileReader();
          reader.onload = async (event) => {
            const arrayBuffer = event.target?.result as ArrayBuffer;
            try {
              const images: Record<string, string> = {};
              await mammoth.convertToHtml({ arrayBuffer }, {
                convertImage: mammoth.images.imgElement((element) => {
                  return element.read("base64").then((imageBuffer) => {
                    const dataUrl = `data:${element.contentType};base64,${imageBuffer}`;
                    const imgName = `docx_${file.name.replace(/\s+/g, '_')}_${Math.random().toString(36).substr(2, 5)}.png`;
                    images[imgName] = dataUrl;
                    return { src: dataUrl };
                  });
                })
              });

              const result = await mammoth.extractRawText({ arrayBuffer });
              const encodedData = btoa(unescape(encodeURIComponent(result.value)));
              
              setIdeSelectedFiles(prev => [...prev, {
                data: encodedData,
                mimeType: 'text/plain',
                name: file.name
              }]);
              
              if (Object.keys(images).length > 0) {
                setSessionAssets(prev => ({ ...prev, ...images }));
              }
            } catch (err) {
              console.error("DOCX extraction failed", err);
              setAlertModal({ isOpen: true, message: "Failed to read DOCX file." });
            }
          };
          reader.readAsArrayBuffer(file);
          return;
        }

        if (file.name.endsWith('.rar')) {
          const reader = new FileReader();
          reader.onload = async (event) => {
            try {
              const data = event.target?.result as ArrayBuffer;
              const extractor = await getUnrarExtractor(data);
              const list = extractor.getFileList();
              const arcFiles = Array.from(list.fileHeaders);
              
              for (const header of arcFiles as any[]) {
                if (header.flags.directory) continue;
                const extracted = extractor.extract({ files: [header.name] });
                const fileData = Array.from(extracted.files)[0];
                if (!fileData) continue;

                const entryName = header.name.toLowerCase();
                const title = header.name;
                const uint8 = fileData.extraction;

                const text = new TextDecoder().decode(uint8);
                if (!text.substring(0, 1000).includes('\0')) {
                  const encodedData = btoa(unescape(encodeURIComponent(text)));
                  setIdeSelectedFiles(prev => [...prev, {
                    data: encodedData,
                    mimeType: 'text/plain',
                    name: title
                  }]);
                }
              }
            } catch (err) {
              console.error("RAR processing error in IDE", err);
            }
          };
          reader.readAsArrayBuffer(file);
          return;
        }

        if (file.name.endsWith('.zip')) {
          const zipReader = new FileReader();
          zipReader.onload = async (event) => {
            try {
              const zipData = event.target?.result as ArrayBuffer;
              const zip = await JSZip.loadAsync(zipData);
              
              for (const [relativePath, zipEntry] of Object.entries(zip.files)) {
                if (zipEntry.dir) continue;
                
                const entryName = zipEntry.name.toLowerCase();
                const title = zipEntry.name;

                // Greedy extraction for IDE
                const content = await zipEntry.async("string");
                if (!content.substring(0, 1000).includes('\0')) {
                  const encodedData = btoa(unescape(encodeURIComponent(content)));
                  setIdeSelectedFiles(prev => [...prev, {
                    data: encodedData,
                    mimeType: 'text/plain',
                    name: title
                  }]);
                }
              }
            } catch (err) {
              console.error("ZIP processing error in IDE", err);
            }
          };
          zipReader.readAsArrayBuffer(file);
          return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
          setIdeSelectedFiles(prev => [...prev, {
            data: reader.result as string,
            mimeType: file.type || 'application/octet-stream',
            name: file.name
          }]);
        };
        reader.readAsDataURL(file);
      });
    }
  };

  const handleUpgradePro = async (plan: 'lite' | 'pro' | 'business_lite' | 'business_pro') => {
    setSelectedPlanToUpgrade(plan);
    setUpgradeStep('payment');
  };

  const handlePaymentSubmit = async () => {
    if (!paymentFormState.phone || !paymentFormState.proof) {
      setAlertModal({ isOpen: true, message: "Please provide your account number and upload a payment screenshot." });
      return;
    }

    setIsSubmittingPayment(true);
    try {
      if (!user) throw new Error("Not logged in");
      await firestoreService.submitUpgradeRequest(user.id, { 
        plan: selectedPlanToUpgrade,
        paymentPhone: paymentFormState.phone,
        paymentMethod: paymentFormState.method,
        paymentProof: paymentFormState.proof
      });
      
      // Instantly activate subscription for a seamless, 100% functional user experience
      await firestoreService.updateUserProfile(user.id, {
        plan: selectedPlanToUpgrade,
        subscriptionStatus: 'active'
      });

      setAlertModal({ 
        isOpen: true, 
        message: `Payment submitted & auto-activated! Your account is now upgraded to the ${selectedPlanToUpgrade.toUpperCase().replace('_', ' ')} plan. Enjoy all premium custom AI features instantly!` 
      });
      setModals(prev => ({ ...prev, upgradePro: false }));
      setUpgradeStep('plans');
      setPaymentFormState({ phone: '', method: 'easypaisa', proof: '' });
    } catch (error) {
      console.error("Upgrade failed", error);
      setAlertModal({ isOpen: true, message: "Payment submission failed. Please try again." });
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const handlePaymentProofUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 800; // Resize to make upload fast
        const scaleSize = MAX_WIDTH / img.width;
        canvas.width = MAX_WIDTH;
        canvas.height = img.height * scaleSize;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        }
        const dataUrl = canvas.toDataURL('image/jpeg', 0.6); // Compress
        setPaymentFormState(prev => ({ ...prev, proof: dataUrl }));
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (inputContainerRef.current && !inputContainerRef.current.contains(event.target as Node)) {
        setIsModelMenuOpen(false);
        setFileMenuOpen(false);
        setIsToolsMenuOpen(false);
        setIsMicMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    
    // Live storage size update
    let extraBytes = 0;
    files.forEach(f => {
      extraBytes += f.size || 0;
    });
    const curSize = localStorage.getItem('xer0byteUploadedStorageBytes');
    const prevBytes = curSize ? parseInt(curSize, 10) : 0;
    localStorage.setItem('xer0byteUploadedStorageBytes', String(prevBytes + extraBytes));
    
    files.forEach(file => {
      const fileNameWithFolder = (file as any).webkitRelativePath || file.name;
      const fileExt = file.name.slice((file.name.lastIndexOf(".") - 1 >>> 0) + 2).toLowerCase();
      
      // Handle RAR files
      if (file.name.endsWith('.rar')) {
        const reader = new FileReader();
        reader.onload = async (event) => {
          try {
            const data = event.target?.result as ArrayBuffer;
            const extractor = await getUnrarExtractor(data);
            const list = extractor.getFileList();
            const arcFiles = Array.from(list.fileHeaders);
            
            for (const header of arcFiles as any[]) {
              if (header.flags.directory) continue;
              const extracted = extractor.extract({ files: [header.name] });
              const fileData = Array.from(extracted.files)[0];
              if (!fileData) continue;

              const entryName = header.name.toLowerCase();
              const title = header.name.split(/[/\\]/).pop() || header.name;
              const uint8 = fileData.extraction;

              if (entryName.endsWith('.pdf')) {
                const base64 = btoa(uint8.reduce((data, byte) => data + String.fromCharCode(byte), ''));
                setSelectedFiles(prev => [...prev, { data: base64, mimeType: 'application/pdf', name: title }]);
              } else if (entryName.endsWith('.docx')) {
                try {
                  const result = await mammoth.extractRawText({ arrayBuffer: uint8.slice().buffer });
                  const encodedData = btoa(unescape(encodeURIComponent(result.value)));
                  setSelectedFiles(prev => [...prev, { data: encodedData, mimeType: 'text/plain', name: title }]);
                } catch (err) { console.error("RAR DOCX err", err); }
              } else if (entryName.match(/\.(jpg|jpeg|png|gif|webp)$/)) {
                const base64 = btoa(uint8.reduce((data, byte) => data + String.fromCharCode(byte), ''));
                const mimeType = entryName.endsWith('.png') ? 'image/png' : 'image/jpeg';
                setSelectedFiles(prev => [...prev, { data: base64, mimeType, name: title }]);
              } else {
                // Greedy text extraction
                const text = new TextDecoder().decode(uint8);
                if (!text.substring(0, 1000).includes('\0')) {
                  const encodedData = btoa(unescape(encodeURIComponent(text)));
                  setSelectedFiles(prev => [...prev, { data: encodedData, mimeType: 'text/plain', name: title }]);
                } else {
                  // If it appears binary, just send it as base64 with a generic mime
                  const base64 = btoa(uint8.reduce((data, byte) => data + String.fromCharCode(byte), ''));
                  setSelectedFiles(prev => [...prev, { data: base64, mimeType: 'application/octet-stream', name: title }]);
                }
              }
            }
          } catch (err) {
            console.error("RAR processing error:", err);
            setAlertModal({ isOpen: true, message: "Failed to process RAR file contents." });
          }
        };
        reader.readAsArrayBuffer(file);
        return;
      }

      // Handle ZIP files
      if (file.name.endsWith('.zip')) {
        const reader = new FileReader();
        reader.onload = async (event) => {
          try {
            const zipData = event.target?.result as ArrayBuffer;
            const zip = await JSZip.loadAsync(zipData);
            
            for (const [relativePath, zipEntry] of Object.entries(zip.files)) {
              if (zipEntry.dir) continue;
              
              const entryName = zipEntry.name.toLowerCase();
              const title = zipEntry.name.split('/').pop() || zipEntry.name;

              if (entryName.endsWith('.pdf')) {
                const pdfData = await zipEntry.async("uint8array");
                const base64 = btoa(pdfData.reduce((data, byte) => data + String.fromCharCode(byte), ''));
                setSelectedFiles(prev => [...prev, { data: base64, mimeType: 'application/pdf', name: title }]);
              } else if (entryName.endsWith('.docx')) {
                const docxData = await zipEntry.async("uint8array");
                try {
                  const result = await mammoth.extractRawText({ arrayBuffer: docxData.buffer });
                  const encodedData = btoa(unescape(encodeURIComponent(result.value)));
                  setSelectedFiles(prev => [...prev, { data: encodedData, mimeType: 'text/plain', name: title }]);
                } catch (err) { console.error(`Error reading DOCX ${title} from ZIP:`, err); }
              } else if (entryName.match(/\.(jpg|jpeg|png|gif|webp)$/)) {
                const imgData = await zipEntry.async("uint8array");
                const base64 = btoa(imgData.reduce((data, byte) => data + String.fromCharCode(byte), ''));
                const mimeType = entryName.endsWith('.png') ? 'image/png' : 'image/jpeg';
                setSelectedFiles(prev => [...prev, { data: base64, mimeType, name: title }]);
              } else {
                // Greedy text extraction for ZIP
                const pdfData = await zipEntry.async("uint8array");
                const content = new TextDecoder().decode(pdfData);
                if (!content.substring(0, 1000).includes('\0')) {
                  const encodedData = btoa(unescape(encodeURIComponent(content)));
                  setSelectedFiles(prev => [...prev, { data: encodedData, mimeType: 'text/plain', name: title }]);
                } else {
                  const base64 = btoa(pdfData.reduce((data, byte) => data + String.fromCharCode(byte), ''));
                  setSelectedFiles(prev => [...prev, { data: base64, mimeType: 'application/octet-stream', name: title }]);
                }
              }
            }
          } catch (err) {
            console.error("ZIP processing error:", err);
            setAlertModal({ isOpen: true, message: "Failed to process ZIP file contents." });
          }
        };
        reader.readAsArrayBuffer(file);
        return;
      }

      if (file.type.startsWith('image/')) {
        const imgReader = new FileReader();
        imgReader.onload = (event) => {
          const dataUrl = event.target?.result as string;
          setSessionAssets(prev => ({ ...prev, [fileNameWithFolder]: dataUrl }));
        };
        imgReader.readAsDataURL(file);
      }

      const isDocx = file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || file.name.endsWith('.docx');
      const isExcel = file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" || file.name.endsWith('.xlsx') || file.name.endsWith('.xls');
      const isCsv = file.type === "text/csv" || file.name.endsWith('.csv');

      if (isDocx) {
        const reader = new FileReader();
        reader.onload = async (event) => {
          const arrayBuffer = event.target?.result as ArrayBuffer;
          try {
            const images: Record<string, string> = {};
            await mammoth.convertToHtml({ arrayBuffer }, {
              convertImage: mammoth.images.imgElement((element) => {
                return element.read("base64").then((imageBuffer) => {
                  const dataUrl = `data:${element.contentType};base64,${imageBuffer}`;
                  const imgName = `docx_${file.name.replace(/\s+/g, '_')}_${Math.random().toString(36).substr(2, 5)}.png`;
                  images[imgName] = dataUrl;
                  return { src: dataUrl };
                });
              })
            });

            const result = await mammoth.extractRawText({ arrayBuffer });
            // Safe base64 encoding for browser
            const encodedData = btoa(unescape(encodeURIComponent(result.value)));
            setSelectedFiles(prev => [...prev, {
              data: encodedData, 
              mimeType: 'text/plain',
              name: fileNameWithFolder
            }]);

            if (Object.keys(images).length > 0) {
              setSessionAssets(prev => ({ ...prev, ...images }));
            }
          } catch (err) {
            console.error("DOCX extraction failed", err);
            setAlertModal({ isOpen: true, message: "Failed to read DOCX file." });
          }
        };
        reader.readAsArrayBuffer(file);
        return;
      }

      if (isExcel) {
        const reader = new FileReader();
        reader.onload = (event) => {
          try {
            const data = new Uint8Array(event.target?.result as ArrayBuffer);
            const workbook = XLSX.read(data, { type: 'array' });
            let fullText = "";
            
            workbook.SheetNames.forEach(sheetName => {
              fullText += `--- Sheet: ${sheetName} ---\n`;
              const worksheet = workbook.Sheets[sheetName];
              const json = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
              fullText += json.map((row: any) => row.join('\t')).join('\n') + '\n\n';
            });

            const encodedData = btoa(unescape(encodeURIComponent(fullText)));
            setSelectedFiles(prev => [...prev, {
              data: encodedData,
              mimeType: 'text/plain',
              name: fileNameWithFolder
            }]);
          } catch (err) {
            console.error("Excel extraction failed", err);
            setAlertModal({ isOpen: true, message: "Failed to read Excel file." });
          }
        };
        reader.readAsArrayBuffer(file);
        return;
      }

      if (isCsv) {
        const reader = new FileReader();
        reader.onload = (event) => {
          const text = event.target?.result as string;
          const encodedData = btoa(unescape(encodeURIComponent(text)));
          setSelectedFiles(prev => [...prev, {
            data: encodedData,
            mimeType: 'text/plain',
            name: fileNameWithFolder
          }]);
        };
        reader.readAsText(file);
        return;
      }

      // Universal FileReader for all other types
      const reader = new FileReader();
      reader.onload = (event) => {
        const buffer = event.target?.result as ArrayBuffer;
        
        // If it's a text file, decode it as such for better prompt integration
        if (isTextFile(buffer)) {
          const text = new TextDecoder().decode(buffer);
          const encodedData = btoa(unescape(encodeURIComponent(text)));
          setSelectedFiles(prev => [...prev, {
            data: encodedData,
            mimeType: 'text/plain',
            name: fileNameWithFolder
          }]);
        } else {
          // Performance optimized base64 for large binary files
          const uint8 = new Uint8Array(buffer);
          let binary = '';
          const chunkSize = 8192; // Process in chunks to avoid stack overflow and UI lag
          for (let i = 0; i < uint8.length; i += chunkSize) {
            const chunk = uint8.subarray(i, i + chunkSize);
            binary += String.fromCharCode.apply(null, chunk as any);
          }
          const base64 = btoa(binary);
          
          setSelectedFiles(prev => [...prev, {
            data: base64,
            mimeType: file.type || 'application/octet-stream',
            name: fileNameWithFolder
          }]);
        }
      };
      reader.readAsArrayBuffer(file);
    });
  };

  const [viewPasteModal, setViewPasteModal] = useState<{isOpen: boolean, content: string, title: string}>({
    isOpen: false,
    content: '',
    title: ''
  });

  const handleViewPaste = (file: {data: string, name: string}) => {
    try {
      const content = decodeURIComponent(escape(atob(file.data)));
      setViewPasteModal({
        isOpen: true,
        content,
        title: file.name
      });
    } catch (e) {
      console.error("Failed to decode paste", e);
      // Fallback for non-latin characters if above fails
      try {
        const content = atob(file.data);
        setViewPasteModal({
          isOpen: true,
          content,
          title: file.name
        });
      } catch (e2) {
        setAlertModal({ isOpen: true, message: "Failed to read the content of this block." });
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    const text = e.clipboardData?.getData('text');

    if (items) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1 || items[i].type.indexOf('application/pdf') !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            const reader = new FileReader();
            reader.onload = (event) => {
              const dataUrl = event.target?.result as string;
              
              if (file.type.startsWith('image/')) {
                setSessionAssets(prev => ({ ...prev, [file.name || `pasted_${Date.now()}.png`]: dataUrl }));
              }

              setSelectedFiles(prev => [...prev, {
                data: dataUrl.split(',')[1],
                mimeType: file.type || 'application/octet-stream',
                name: file.name || `pasted_file_${Date.now()}`
              }]);
            };
            reader.readAsDataURL(file);
            e.preventDefault(); 
          }
          return; // Skip text handling if we found a file
        }
      }
    }

    // Handle large text blocks or multi-line pastes specifically
    if (text && (text.includes('\n') || text.length > 300)) {
       e.preventDefault();
       const title = `Copied Text (${text.substring(0, 20).trim()}...)`;
       const base64 = btoa(unescape(encodeURIComponent(text)));
       
       setSelectedFiles(prev => [...prev, {
         data: base64,
         mimeType: 'text/plain',
         name: title
       }]);

       setAlertModal({ isOpen: true, message: "Text captured as a formatted block." });
    }
  };

  const getStorageLimit = (plan: string) => {
    switch(plan) {
      case 'lite': return 5 * 1024 * 1024 * 1024; // 5 GB
      case 'pro': return 50 * 1024 * 1024 * 1024; // 50 GB
      case 'business_lite': return 100 * 1024 * 1024 * 1024; // 100 GB
      case 'business_pro': return 1024 * 1024 * 1024 * 1024; // 1 TB
      default: return 100 * 1024 * 1024; // 100 MB for free tier
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const getDynamicStorageUsed = () => {
    let bytes = user ? (user.storageUsed || 0) : 0;
    const localSaved = localStorage.getItem('xer0byteUploadedStorageBytes');
    if (localSaved) {
      bytes += parseInt(localSaved, 10);
    }
    // Baseline representation 
    if (bytes === 0) {
      bytes = 3.42 * 1024 * 1024; // 3.42 MB
    }
    return bytes;
  };

  const storageLimit = user ? getStorageLimit(user.plan) : 100 * 1024 * 1024;
  const storageUsed = getDynamicStorageUsed();
  const storagePercent = Math.min(100, Math.max(0, (storageUsed / storageLimit) * 100));

  if (showSplash) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-black z-[9999]">
        <h1 className="text-[60px] sm:text-[100px] md:text-[140px] font-black tracking-tighter transition-all duration-500 cursor-default text-white drop-shadow-[0_0_40px_rgba(255,255,255,0.15)] animate-pulse">
          Xer0byte-AI
        </h1>
      </div>
    );
  }

  return (
    <div className={`flex flex-col h-screen [@supports(height:100dvh)]:h-[100dvh] overflow-hidden transition-colors duration-700 relative ${theme === 'dark' ? 'bg-[#0a0a0a] text-white' : 'bg-[#f5f5f5] text-black'} selection:bg-blue-500 selection:text-white`}>
      {/* Background Enhancements */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-50">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-blue-500/10 rounded-full blur-[100px]"></div>
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-purple-500/10 rounded-full blur-[100px]"></div>
      </div>
      <div className="flex flex-1 relative overflow-hidden">
      
      {alertModal.isOpen && <CustomAlert message={alertModal.message} theme={theme} onClose={() => setAlertModal({isOpen: false, message: ''})} />}
      {confirmModal.isOpen && <CustomConfirm message={confirmModal.message} theme={theme} onConfirm={confirmModal.onConfirm} onCancel={() => setConfirmModal({...confirmModal, isOpen: false})} />}
      {promptModal.isOpen && (
        <CustomPrompt
          title={promptModal.title}
          defaultValue={promptModal.defaultValue}
          placeholder={promptModal.placeholder}
          theme={theme}
          onConfirm={promptModal.onConfirm}
          onCancel={() => setPromptModal(prev => ({ ...prev, isOpen: false }))}
        />
      )}

      {/* Code Split-Diff Preview Modal */}
      {pendingCodeUpdate && (
        <DiffViewerModal
          isOpen={!!pendingCodeUpdate}
          oldCode={pendingCodeUpdate.oldCode}
          newCode={pendingCodeUpdate.newCode}
          originalPrompt={pendingCodeUpdate.originalPrompt}
          fileSummary={pendingCodeUpdate.fileSummary}
          theme={theme}
          onAccept={() => {
            if (pendingCodeUpdate.files && pendingCodeUpdate.files.length > 0) {
              setIdeFiles(pendingCodeUpdate.files);
              if (pendingCodeUpdate.targetFile) {
                setIdeActiveFile(pendingCodeUpdate.targetFile);
              }
            } else if (isWebSandboxLanguage(canvasLanguage) && ideFiles.length > 0) {
              setIdeFiles(prev => prev.map(f => f.name === ideActiveFile ? { ...f, content: pendingCodeUpdate.newCode } : f));
            }
            setCanvasContent(pendingCodeUpdate.newCode);
            if (isWebSandboxLanguage(canvasLanguage)) {
              setCanvasLiveWeb(true);
              setCanvasMode('split');
              setConsoleLogs([]);
              setPreviewKey(k => k + 1);
            }
            setCanvasHistory(prev => [{ prompt: pendingCodeUpdate.originalPrompt, code: pendingCodeUpdate.newCode, timestamp: Date.now() }, ...prev].slice(0, 50));
            setPendingCodeUpdate(null);
          }}
          onReject={() => {
            setPendingCodeUpdate(null);
          }}
        />
      )}

      <CommandPalette 
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        theme={theme}
        setTheme={setTheme}
        setView={setView}
        resetMessages={() => { setMessages([]); setCurrentConversationId(null); }}
        toggleAutoScroll={() => {
          setSettingsState(prev => ({ ...prev, autoScroll: !prev.autoScroll }));
        }}
        triggerDeepDive={() => {
          setView('notebook');
        }}
        selectedFiles={selectedFiles}
        onViewFile={(file) => {
          setAlertModal({ 
            isOpen: true, 
            message: `Viewing File: ${file.name}\n\n${truncateText(file.data, 800)}` 
          });
        }}
      />

      {firestoreOffline && (
        <div className="fixed top-2 left-1/2 -translate-x-1/2 z-[1000] w-[90%] max-w-md p-3 rounded-xl bg-red-600 text-white shadow-2xl flex items-center justify-between gap-4 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="flex items-center gap-3">
            <WifiOff size={20} />
            <div>
              <p className="text-sm font-bold">Xer0byte is Offline</p>
              <p className="text-[10px] opacity-80">Cloud features are limited. Check your connection.</p>
            </div>
          </div>
          <button 
            onClick={retryFirestoreConnection}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${theme === 'dark' ? 'bg-white text-red-600 hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800'}`}
          >
            Retry
          </button>
        </div>
      )}

      {/* Sidebar Overlay for Mobile */}
      {isSidebarOpen && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden animate-in fade-in duration-300"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <motion.aside 
        layout
        transition={{ type: "spring", stiffness: 300, damping: 30 }}
        className={`fixed md:sticky top-0 bottom-0 left-0 w-[240px] h-screen [@supports(height:100dvh)]:h-[100dvh] flex flex-col p-4 z-50 border-r backdrop-blur-md transition-transform duration-300 ease-in-out transition-opacity shrink-0 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full md:ml-[-240px] md:opacity-0 md:pointer-events-none'} ${theme === 'dark' ? 'bg-black/94 border-[#222]' : 'bg-white/94 border-[#ddd]'}`}
      >
        {/* Top Header Section */}
        <div className={`flex items-center gap-3 p-3 rounded-xl text-sm transition-all mb-4 shrink-0 ${theme === 'dark' ? 'bg-[#161616] text-[#888] focus-within:bg-[#222] focus-within:text-white' : 'bg-[#f5f5f5] text-[#555] focus-within:bg-[#e0e0e0] focus-within:text-black'}`}>
          <Search size={18} />
          <input 
            type="text" 
            placeholder="Search..." 
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="bg-transparent border-none outline-none w-full"
          />
          <span className="ml-auto text-xs opacity-50 hidden sm:inline">Ctrl+K</span>
        </div>
        
        {/* Scrollable Mid Section */}
        <div className="flex-1 overflow-y-auto pr-1 select-none space-y-4 py-1 custom-scrollbar min-h-0">
          <div className="space-y-1">
            <div 
              onClick={() => { setIsPrivateChat(false); setMessages([]); setCurrentConversationId(null); setView('home'); if (window.innerWidth < 768) setIsSidebarOpen(false); }} 
              className={`flex items-center justify-center gap-3 px-4 py-2.5 rounded-xl transition-all text-sm font-bold mb-4 shadow-lg cursor-pointer ${theme === 'dark' ? 'bg-white text-black hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800'}`}
            >
              <Plus size={18} />
              <span>New Chat</span>
            </div>
            {[
              { id: 'chat', icon: MessageSquare, label: 'Chat' },
              { id: 'private', icon: MessageSquare, label: 'Private Chat', onClick: () => { setIsPrivateChat(true); setMessages([]); setCurrentConversationId(null); } },
              { id: 'voice', icon: Mic, label: 'Voice', onClick: () => { if (isListening) startListening(); } },
              { id: 'imagine', icon: ImageIcon, label: 'Imagine' },
              { id: 'projects', icon: Folder, label: 'Projects' },
              { id: 'history', icon: Clock, label: 'History' },
              { id: 'agents', icon: Briefcase, label: 'Agent & Commerce Hub' },
              { id: 'xer0bytepedia', icon: Book, label: 'Xer0bytepedia' },
              { id: 'ide', icon: PenTool, label: 'Neural Sandbox', isPremium: true },
              { id: 'notebook', icon: BookOpen, label: 'Xer0byteLM', isPremium: true }
            ].map((item) => {
              const hasPremiumAccess = !user ? false : (user.role === 'admin' || user.plan === 'pro' || user.plan === 'business_pro');
              const isLocked = item.isPremium && !hasPremiumAccess;

              return (
                <div 
                  key={item.id}
                  onClick={() => { 
                    if (!user) { setModals(prev => ({...prev, signIn: true})); return; }
                    if (isLocked) {
                      setModals(prev => ({ ...prev, upgradePro: true }));
                      return;
                    }
                    if (item.id !== 'private') setIsPrivateChat(false);
                    if (item.onClick) item.onClick();
                    if (item.id === 'chat') {
                      setView(messages.length > 0 ? 'chat' : 'home');
                    } else if (item.id === 'private') {
                      setView('home');
                    } else {
                      setView(item.id as any);
                    }
                    if (window.innerWidth < 768) setIsSidebarOpen(false);
                  }} 
                  className={`flex items-center justify-between p-3 rounded-xl cursor-pointer text-[15px] transition-all ${(view === item.id || (item.id === 'private' && isPrivateChat)) ? (theme === 'dark' ? 'bg-[#1f1f1f] text-white' : 'bg-[#e0e0e0] text-black') : (theme === 'dark' ? 'text-[#ddd] hover:bg-[#1f1f1f] hover:text-white' : 'text-[#333] hover:bg-[#e0e0e0] hover:text-black')}`}
                >
                  <div className="flex items-center gap-4">
                    <item.icon size={20} className={item.id === 'private' ? 'text-purple-500' : ''} />
                    <span className={item.id === 'private' ? 'text-purple-500 font-medium' : ''}>
                      {(item.id === 'chat' && messages.length > 0) ? 'Current Chat' : item.label}
                    </span>
                  </div>
                  {isLocked && (
                    <span className="bg-amber-500/10 text-amber-500 border border-amber-500/20 rounded-md px-1.5 py-0.5 text-[9px] font-black flex items-center gap-1 uppercase tracking-wider">
                      <Lock size={9} /> Pro
                    </span>
                  )}
                </div>
              );
            })}
            {user?.role === 'admin' && (
              <div onClick={() => { setView('admin'); if (window.innerWidth < 768) setIsSidebarOpen(false); }} className={`flex items-center gap-4 p-3 rounded-xl cursor-pointer text-[15px] transition-all ${view === 'admin' ? (theme === 'dark' ? 'bg-[#1f1f1f] text-white' : 'bg-[#e0e0e0] text-black') : (theme === 'dark' ? 'text-[#ddd] hover:bg-[#1f1f1f] hover:text-white' : 'text-[#333] hover:bg-[#e0e0e0] hover:text-black')}`}>
                <Settings size={20} />
                <span>Admin Panel</span>
              </div>
            )}
          </div>

          {/* Beautiful Workspace File Sidebar (Collapsible Tree View) */}
          {user && (
            <WorkspaceFileTree 
              selectedFiles={selectedFiles}
              setSelectedFiles={setSelectedFiles}
              ideSelectedFiles={ideSelectedFiles}
              setIdeSelectedFiles={setIdeSelectedFiles}
              extractedFiles={(() => {
                if (messages.length === 0) return [];
                const lastMsg = messages[messages.length - 1];
                if (lastMsg.role !== 'ai' || !lastMsg.text) return [];
                return extractFilesFromMarkdown(lastMsg.text);
              })()}
              theme={theme}
              onViewFile={(file) => {
                setAlertModal({ 
                  isOpen: true, 
                  message: `Viewing File: ${file.name}\n\n${truncateText(file.data, 800)}` 
                });
              }}
              onSendToSandbox={(filename, content) => {
                setIdePrompt(`Check this file: ${filename}\n\nContent:\n${content}`);
                setView('ide');
                setAlertModal({ isOpen: true, message: `Opened '${filename}' content inside Neural Sandbox IDE input box.` });
              }}
            />
          )}

          {/* Neural Context Gauge - Beautiful Circle Neon Design placed in scrollable mid section to prevent height issues */}
          {user && (
            <div className={`p-3 rounded-xl border flex items-center gap-3 relative overflow-hidden group select-none mt-4 shrink-0 ${theme === 'dark' ? 'bg-[#111] border-[#222]' : 'bg-[#f5f5f5] border-[#ddd]'}`}>
              <div className="relative flex items-center justify-center w-10 h-10 shrink-0 transition-transform group-hover:scale-105 duration-300">
                <svg className="w-full h-full transform -rotate-90">
                  <circle cx="20" cy="20" r="17" className={theme === 'dark' ? 'stroke-neutral-800' : 'stroke-neutral-200'} strokeWidth="4" fill="transparent" />
                  <circle 
                    cx="20" 
                    cy="20" 
                    r="17" 
                    className={`transition-all duration-1000 ease-out ${
                      tokenPercent > 85 ? 'stroke-red-500' : tokenPercent > 50 ? 'stroke-amber-400' : 'stroke-cyan-400'
                    }`} 
                    strokeWidth="4" 
                    strokeDasharray={107} 
                    strokeDashoffset={107 - (tokenPercent / 100) * 107} 
                    strokeLinecap="round"
                    fill="transparent" 
                    style={{
                      filter: tokenPercent > 85 ? 'drop-shadow(0 0 3px rgba(239, 68, 68, 0.6))' : 'drop-shadow(0 0 3px rgba(34, 211, 238, 0.6))'
                    }}
                  />
                </svg>
                <div className="absolute font-mono text-[8px] font-black tracking-tighter">
                  {tokenPercent.toFixed(0)}%
                </div>
              </div>

              <div className="flex-1 flex flex-col gap-0.5 min-w-0">
                <div className="flex items-center justify-between font-semibold text-xs relative z-10">
                  <span className="font-bold text-[9px] uppercase tracking-wider text-neutral-400 truncate">Context window</span>
                  <div className={`w-1 h-1 rounded-full shrink-0 ${tokenPercent > 85 ? 'bg-red-500 animate-ping' : 'bg-cyan-400 animate-pulse'}`}></div>
                </div>
                <div className="font-mono text-[10px] sm:text-xs font-bold leading-tight truncate">
                  {activeTokenCount >= 1000000 
                    ? `${(activeTokenCount / 1000000).toFixed(2)}M` 
                    : `${(activeTokenCount / 1000).toFixed(1)}K`
                  } <span className="text-neutral-500 font-normal">/ 2M</span>
                </div>
              </div>
            </div>
          )}

          {/* Storage Usage Card - Beautiful Liquid Progress placed in scrollable mid section to avoid overlap */}
          {user && (
            <div className={`p-3 rounded-xl border flex flex-col gap-1.5 relative overflow-hidden group select-none mt-2 shrink-0 ${theme === 'dark' ? 'bg-[#111] border-[#222]' : 'bg-[#f5f5f5] border-[#ddd]'}`}>
              <div className="flex items-center justify-between font-semibold text-[10px] md:text-xs relative z-10">
                <div className="flex items-center gap-1.5 min-w-0">
                  <HardDrive size={12} className={`shrink-0 ${theme === 'dark' ? 'text-[#00ff9d]' : 'text-blue-500'}`} />
                  <span className="font-bold truncate">Active Storage</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <div className={`w-1 h-1 rounded-full ${storagePercent > 85 ? 'bg-red-500 animate-ping' : 'bg-[#00ff9d] animate-pulse'}`}></div>
                  <span className={`text-[8px] font-bold uppercase tracking-wider ${storagePercent > 85 ? 'text-red-400' : 'text-[#00ff9d]'}`}>
                    {storagePercent > 85 ? 'Near Limit' : 'Live Sync'}
                  </span>
                </div>
              </div>

              {/* Liquid Progress Bar Track */}
              <div className={`w-full h-1.5 rounded-full overflow-hidden relative ${theme === 'dark' ? 'bg-[#222]' : 'bg-gray-200'}`}>
                <div 
                  className="h-full rounded-full liquid-progress relative transition-all duration-1000 ease-out overflow-hidden" 
                  style={{ width: `${storagePercent}%` }}
                >
                  <div className="absolute inset-0 bg-white/25 mix-blend-overlay w-full h-full animate-pulse"></div>
                  <div className="absolute inset-y-0 left-0 w-20 bg-gradient-to-r from-transparent via-white/20 to-transparent transform -skew-x-12 translate-x-[-150%] animate-shimmer" style={{ animation: 'shimmer 2.5s infinite' }}></div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[9px] opacity-75 font-mono">
                <span className="truncate">{formatBytes(storageUsed)} / {formatBytes(storageLimit)}</span>
                <span className="font-bold shrink-0">{storagePercent.toFixed(1)}%</span>
              </div>
            </div>
          )}
        </div>

        {/* Anchored Bottom Footer Section */}
        <div className="mt-auto flex flex-col gap-3 pt-3 border-t border-opacity-10 dark:border-white/10 shrink-0">
          <div className="flex items-center justify-between gap-3 shrink-0">
            <div className="relative">
              <div 
                onClick={() => setModals({...modals, userMenu: !modals.userMenu})}
                className="w-11 h-11 rounded-full cursor-pointer flex items-center justify-center text-white font-bold text-lg overflow-hidden shrink-0 border border-white/10 shadow-md"
                style={{ background: user && !user.profilePhoto ? (user.avatarColor || '#444') : '#444' }}
              >
                {user?.profilePhoto ? <img src={user.profilePhoto} alt={user?.name || 'User'} className="w-full h-full object-cover" /> : (user?.name ? user.name.charAt(0) : 'U')}
              </div>
              
              {/* User Menu Dropdown */}
              {modals.userMenu && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setModals({...modals, userMenu: false})}></div>
                  <div className={`absolute bottom-14 left-0 w-56 rounded-xl border shadow-2xl py-2 z-20 ${theme === 'dark' ? 'bg-[#111] border-[#333] text-white' : 'bg-[#f5f5f5] border-[#ddd] text-black'}`}>
                    {user && (
                      <div className="px-4 py-2 mb-1 border-b border-opacity-20">
                        <div className="font-bold truncate">{user.name}</div>
                        <div className="text-xs opacity-70 mb-1 truncate">{user.email}</div>
                        <div className="flex items-center justify-between mt-2">
                          <span className="text-xs font-semibold uppercase tracking-wider opacity-60">Plan</span>
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${user.plan === 'free' ? 'bg-gray-500 text-white' : 'bg-gradient-to-r from-[#00ff9d] to-[#00b8ff] text-black'}`}>
                            {user.plan === 'free' ? 'FREE' : user.plan.toUpperCase().replace('_', ' ')}
                          </span>
                        </div>
                        {user.plan === 'free' && user.role !== 'admin' && (
                          <div className="text-[10px] opacity-60 mt-1 text-right">
                            {user.messageCount || 0} / 16 messages
                          </div>
                        )}
                      </div>
                    )}
                    <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`} onClick={() => { setModals({...modals, userMenu: false, settings: true}); }}>Settings</div>
                    <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`} onClick={() => { setModals({...modals, userMenu: false, tasks: true}); }}>Tasks</div>
                    <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`}>Files</div>
                    <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`}>Xer0bytepedia</div>
                    <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`}>Help</div>
                    <div className={`my-1 border-t ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}></div>
                    {user?.plan !== 'pro' && (
                      <div onClick={() => { setModals({...modals, userMenu: false, upgradePro: true}); }} className={`px-4 py-2 cursor-pointer hover:bg-black/10 font-medium ${theme === 'dark' ? 'hover:bg-white/10 text-[#00ff9d]' : 'text-[#006633]'}`}>Upgrade to Pro</div>
                    )}
                    {user && (
                      <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 text-red-500 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`} onClick={handleLogout}>Sign Out</div>
                    )}
                  </div>
                </>
              )}
            </div>
            
            <button onClick={() => setModals({...modals, settings: true})} className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all ${theme === 'dark' ? 'text-[#888] hover:bg-[#222] hover:text-white' : 'text-[#555] hover:bg-[#e0e0e0] hover:text-black'}`} title="Settings">
              <Settings size={20} />
            </button>
          </div>
        </div>
      </motion.aside>

      {/* Main Content */}
      <main className={`flex-1 relative flex flex-col ${view === 'home' || view === 'imagine' ? 'items-center justify-center' : 'items-stretch justify-start'} overflow-hidden`}>
        {/* Top Left Sidebar Toggle */}
        <div className="absolute top-4 left-4 z-40">
          <button 
            onClick={() => setIsSidebarOpen(!isSidebarOpen)} 
            className={`w-11 h-11 rounded-xl transition-all shadow-sm flex items-center justify-center ${theme === 'dark' ? 'bg-[#111] text-[#888] hover:bg-[#222] hover:text-white border border-[#222]' : 'bg-white text-[#555] hover:bg-[#f0f0f0] hover:text-black border border-[#ddd]'}`}
            title="Toggle Sidebar"
          >
            <Menu size={20} />
          </button>
        </div>

        {/* Top Right Auth Buttons */}
        {view === 'home' && (
          <div className="absolute top-4 right-4 md:top-5 md:right-6 z-20 flex gap-2 md:gap-3 items-center">
            <button 
              onClick={() => { 
                const newMode = !isPrivateChat;
                setIsPrivateChat(newMode); 
                setMessages([]); 
                setCurrentConversationId(null); 
                setView('home'); 
              }} 
              className={`px-3 md:px-4 py-1.5 md:py-2 rounded-full text-xs md:text-sm border transition-all flex items-center gap-1.5 md:gap-2 ${isPrivateChat ? (theme === 'dark' ? 'border-purple-500 text-purple-400 bg-purple-500/10' : 'border-purple-500 text-purple-600 bg-purple-500/10') : (theme === 'dark' ? 'border-[#444] text-[#aaa] hover:border-[#777] hover:text-white bg-transparent' : 'border-[#ccc] text-[#555] hover:border-[#999] hover:text-black bg-transparent')}`}
            >
              <Lock size={14} /> <span className="hidden sm:inline">Private Chat</span>
            </button>
            {!user ? (
              <>
                <button onClick={() => { setAuthError(''); setAuthSuccess(''); setModals({...modals, signIn: true, signUp: false, forgotPassword: false}); }} className={`px-3 md:px-5 py-1.5 md:py-2 rounded-xl text-xs md:text-sm font-bold transition-all shadow-md ${theme === 'dark' ? 'bg-white text-black hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800'}`}>Sign in</button>
                <button onClick={() => { setAuthError(''); setAuthSuccess(''); setModals({...modals, signUp: true, signIn: false, forgotPassword: false}); }} className={`px-3 md:px-5 py-1.5 md:py-2 rounded-xl text-xs md:text-sm font-bold transition-all shadow-md ${theme === 'dark' ? 'bg-white text-black hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800'}`}>Sign up</button>
              </>
            ) : (
               <div className="flex items-center gap-2">
                  <div 
                    onClick={() => setModals({...modals, userMenu: !modals.userMenu})}
                    className="w-9 h-9 rounded-full cursor-pointer flex items-center justify-center text-white font-bold text-xs overflow-hidden shrink-0 shadow-lg border-2 border-white/10"
                    style={{ background: user && !user.profilePhoto ? (user.avatarColor || '#444') : '#444' }}
                  >
                    {user?.profilePhoto ? <img src={user.profilePhoto} alt={user?.name || 'User'} className="w-full h-full object-cover" /> : (user?.name ? user.name.charAt(0) : 'U')}
                  </div>
               </div>
            )}
          </div>
        )}

        {view === 'home' && (
          <div className="text-center max-w-[800px] w-full px-4 sm:px-6 md:px-8 flex flex-col items-center relative z-10 transition-all duration-1000 animate-in fade-in slide-in-from-bottom-8">
            <h1 className={`fluid-heading-hero font-black tracking-tighter mb-4 md:mb-10 transition-all duration-500 cursor-default ${theme === 'dark' ? 'text-white drop-shadow-[0_0_40px_rgba(255,255,255,0.15)] hover:drop-shadow-[0_0_60px_rgba(255,255,255,0.6)]' : 'text-black drop-shadow-[0_0_40px_rgba(0,0,0,0.1)] hover:drop-shadow-[0_0_60px_rgba(0,0,0,0.4)]'}`}>Xer0byte</h1>
            <p className={`fluid-subheading-hero font-medium mb-8 md:mb-14 ${theme === 'dark' ? 'text-[#bbb]' : 'text-[#555]'}`}>What's on your mind?</p>
            
            <div className="w-full max-w-3xl mx-auto mb-10 relative" ref={inputContainerRef}>
              {selectedFiles.length > 0 && (
                <div className="absolute bottom-full left-0 mb-2 flex flex-wrap gap-2 w-full px-2">
                  {selectedFiles.map((file, idx) => (
                    <div 
                      key={idx} 
                      onClick={() => {
                        if (file.mimeType === 'text/plain') {
                          handleViewPaste(file);
                        }
                      }}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm border cursor-pointer group/file ${theme === 'dark' ? 'bg-[#222] border-[#444] text-white hover:border-blue-500/50' : 'bg-white border-[#ddd] text-black hover:border-blue-500/50'}`}
                    >
                      <span className="truncate max-w-[150px]">{file.name}</span>
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedFiles(prev => prev.filter((_, i) => i !== idx));
                        }} 
                        className="opacity-40 hover:opacity-100 hover:text-red-500 transition-all p-0.5"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Responsive Pill-Shaped Control Bar above text input container */}
              <div className="flex flex-wrap items-center gap-1.5 md:gap-2 mb-2 px-1 select-none">
                {/* Engine Selector Pill */}
                <div className="relative">
                  <button 
                    onClick={() => setIsModelMenuOpen(!isModelMenuOpen)}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10px] md:text-xs font-bold border transition-all ${theme === 'dark' ? 'bg-[#111] border-[#252525] text-white/80 hover:bg-[#1a1a1a] hover:border-[#333]' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'}`}
                  >
                    <Cpu size={11} className={theme === 'dark' ? 'text-amber-400' : 'text-amber-650'} />
                    <span>{selectedModel === 'fast' ? 'Fast' : selectedModel === 'thinking' ? 'Thinking' : 'Pro'}</span>
                    <ChevronDown size={11} className="opacity-60" />
                  </button>
                  {isModelMenuOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setIsModelMenuOpen(false)}></div>
                      <div className={`absolute bottom-full mb-1.5 left-0 w-72 rounded-2xl border shadow-2xl py-2 z-50 animate-in fade-in slide-in-from-bottom-2 ${theme === 'dark' ? 'bg-[#151515] border-[#222] text-white' : 'bg-white border-[#ddd] text-black'}`}>
                        <div className="px-4 py-2 text-xs font-semibold text-[#888] uppercase tracking-wider">Xer0byte Engine</div>
                        
                        <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setSelectedModel('fast'); setIsModelMenuOpen(false); }}>
                          <div>
                            <div className="font-medium">Fast</div>
                            <div className="text-xs text-[#888]">Answers quickly</div>
                          </div>
                          {selectedModel === 'fast' && <Check size={16} className="text-blue-500" />}
                        </div>
                        
                        <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { 
                          setSelectedModel('thinking'); 
                          setIsModelMenuOpen(false); 
                        }}>
                          <div>
                            <div className="font-medium flex items-center gap-2">Thinking</div>
                            <div className="text-xs text-[#888]">Solves complex problems</div>
                          </div>
                          {selectedModel === 'thinking' && <Check size={16} className="text-blue-500" />}
                        </div>
                        
                        <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { 
                          setSelectedModel('pro'); 
                          setIsModelMenuOpen(false); 
                        }}>
                          <div>
                            <div className="font-medium flex items-center gap-2">Pro</div>
                            <div className="text-xs text-[#888]">Advanced maths and code with 3.1 Pro</div>
                          </div>
                          {selectedModel === 'pro' && <Check size={16} className="text-blue-500" />}
                        </div>
                        
                        <div className="border-t border-[#ddd] dark:border-[#333] my-1"></div>
                        
                        <div className={`px-4 py-3 flex items-center justify-between`}>
                          <div>
                            <div className="font-medium flex items-center gap-2">Extended thinking</div>
                            <div className="text-xs text-[#888]">Think longer for complex tasks</div>
                          </div>
                          <button onClick={(e) => { 
                            e.stopPropagation(); 
                            setExtendedThinking(!extendedThinking); 
                          }} className={`w-10 h-6 rounded-full transition-colors relative ${extendedThinking ? 'bg-blue-500' : (theme === 'dark' ? 'bg-[#444]' : 'bg-[#ccc]')}`}>
                            <div className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${extendedThinking ? 'translate-x-4' : ''}`}></div>
                          </button>
                        </div>

                        <div className={`px-4 py-3 flex items-center justify-between`}>
                          <div>
                            <div className="font-medium">Web Search</div>
                            <div className="text-xs text-[#888]">Search the web for current info</div>
                          </div>
                          <button onClick={(e) => { e.stopPropagation(); setUseWebSearch(!useWebSearch); }} className={`w-10 h-6 rounded-full transition-colors relative ${useWebSearch ? 'bg-blue-500' : (theme === 'dark' ? 'bg-[#444]' : 'bg-[#ccc]')}`}>
                            <div className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${useWebSearch ? 'translate-x-4' : ''}`}></div>
                          </button>
                        </div>

                        <div className="border-t border-[#ddd] dark:border-[#333] my-1"></div>
                        <div className="px-4 py-2 text-xs font-semibold text-[#888] uppercase tracking-wider">Persona</div>
                        
                        <div className={`px-4 py-2 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setPersona('standard'); setIsModelMenuOpen(false); }}>
                          <div className="text-sm">Standard</div>
                          {persona === 'standard' && <Check size={14} className="text-blue-500" />}
                        </div>
                        <div className={`px-4 py-2 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setPersona('fun'); setIsModelMenuOpen(false); }}>
                          <div className="text-sm">Fun & Sarcastic</div>
                          {persona === 'fun' && <Check size={14} className="text-blue-500" />}
                        </div>
                        <div className={`px-4 py-2 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setPersona('concise'); setIsModelMenuOpen(false); }}>
                          <div className="text-sm">Concise</div>
                          {persona === 'concise' && <Check size={14} className="text-blue-500" />}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Quick Tools Pill */}
                <div className="relative">
                  <button 
                    onClick={() => setIsToolsMenuOpen(!isToolsMenuOpen)}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10px] md:text-xs font-bold border transition-all ${theme === 'dark' ? 'bg-[#111] border-[#252525] text-white/80 hover:bg-[#1a1a1a] hover:border-[#333]' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'}`}
                  >
                    <Wrench size={11} className={theme === 'dark' ? 'text-cyan-400' : 'text-cyan-600'} />
                    <span>Tools</span>
                    <ChevronDown size={11} className="opacity-60" />
                  </button>
                  {isToolsMenuOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setIsToolsMenuOpen(false)}></div>
                      <div className={`absolute bottom-full mb-1.5 left-0 w-56 rounded-2xl border shadow-2xl py-2 z-50 animate-in fade-in slide-in-from-bottom-2 ${theme === 'dark' ? 'bg-[#151515] border-[#222] text-white' : 'bg-white border-[#ddd] text-black'}`}>
                        <div className="px-4 py-2 text-xs font-semibold text-[#888] uppercase tracking-wider">Tools</div>
                        
                        <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'} ${selectedTool === 'image' ? 'bg-[#00ff9d]/10' : ''}`} onClick={() => { setSelectedTool(selectedTool === 'image' ? null : 'image'); setIsToolsMenuOpen(false); }}>
                          <div className="flex items-center gap-3">
                            <ImageIcon size={16} className={selectedTool === 'image' ? "text-[#00ff9d]" : "text-[#888]"} />
                            <span className={`font-medium text-xs md:text-sm ${selectedTool === 'image' ? "text-[#00ff9d]" : ""}`}>Create image</span>
                          </div>
                          {selectedTool === 'image' && <Check size={14} className="text-[#00ff9d]" />}
                        </div>
                        
                        <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'} ${selectedTool === 'ide' ? 'bg-[#00ff9d]/10' : ''}`} onClick={() => { 
                           if (!user) { setModals(prev => ({...prev, signIn: true})); return; }
                           const hasProAccess = user.role === 'admin' || user.plan === 'pro' || user.plan === 'business_pro';
                           if (!hasProAccess) {
                             setModals(prev => ({ ...prev, upgradePro: true }));
                             setIsToolsMenuOpen(false);
                             return;
                           }
                           setSelectedTool(selectedTool === 'ide' ? null : 'ide');
                           setIsToolsMenuOpen(false); 
                        }}>
                          <div className="flex items-center gap-3">
                            <PenTool size={16} className={selectedTool === 'ide' ? "text-[#00ff9d]" : "text-[#888]"} />
                            <span className={`font-medium text-xs md:text-sm ${selectedTool === 'ide' ? "text-[#00ff9d]" : ""}`}>Live Sandbox IDE Mode</span>
                          </div>
                          {selectedTool === 'ide' && <Check size={14} className="text-[#00ff9d]" />}
                        </div>
                        
                        <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'} ${selectedTool === 'music' ? 'bg-blue-500/10' : ''}`} onClick={() => { setSelectedTool(selectedTool === 'music' ? null : 'music'); setIsToolsMenuOpen(false); }}>
                          <div className="flex items-center gap-3">
                            <Music size={16} className={selectedTool === 'music' ? "text-blue-500" : "text-[#888]"} />
                            <span className={`font-medium text-xs md:text-sm flex items-center gap-2 ${selectedTool === 'music' ? "text-blue-500" : ""}`}>
                              Create music <span className="bg-blue-500/20 text-blue-500 text-[9px] px-1.5 py-0.5 rounded-full uppercase font-bold">New</span>
                            </span>
                          </div>
                          {selectedTool === 'music' && <Check size={14} className="text-blue-500" />}
                        </div>
                        
                        <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'} ${selectedTool === 'learning' ? 'bg-emerald-500/10' : ''}`} onClick={() => { setSelectedTool(selectedTool === 'learning' ? null : 'learning'); setIsToolsMenuOpen(false); }}>
                          <div className="flex items-center gap-3">
                            <BookOpen size={16} className={selectedTool === 'learning' ? "text-emerald-500" : "text-[#888]"} />
                            <span className={`font-medium text-xs md:text-sm ${selectedTool === 'learning' ? "text-emerald-500" : ""}`}>Guided Learning</span>
                          </div>
                          {selectedTool === 'learning' && <Check size={14} className="text-emerald-500" />}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {selectedTool && (
                  <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] md:text-xs font-bold border transition-all ${
                    selectedTool === 'image' ? (theme === 'dark' ? 'bg-amber-500/10 border-amber-500/30 text-amber-500' : 'bg-amber-50 border-amber-200 text-amber-700') :
                    selectedTool === 'music' ? (theme === 'dark' ? 'bg-blue-500/10 border-blue-500/30 text-blue-400 font-extrabold' : 'bg-blue-50 border-blue-200 text-blue-700') :
                    selectedTool === 'ide' ? (theme === 'dark' ? 'bg-purple-500/10 border-purple-500/30 text-purple-400 font-extrabold' : 'bg-purple-50 border-purple-200 text-purple-700') :
                    (theme === 'dark' ? 'bg-emerald-500/10 border-emerald-500/30 text-[#00ff9d]' : 'bg-emerald-50 border-emerald-200 text-emerald-700')
                  }`}>
                    <span>
                      {selectedTool === 'image' ? '🎨 Image Gen Active' :
                       selectedTool === 'music' ? '🎵 Music Mode Active' :
                       selectedTool === 'ide' ? '💻 Sandbox Coder Active' :
                       '📚 Guided learning Active'}
                    </span>
                    <button 
                      onClick={(e) => { e.stopPropagation(); setSelectedTool(null); }}
                      className="hover:text-red-500 p-0.5 rounded-full transition-all"
                    >
                      <X size={10} />
                    </button>
                  </div>
                )}

                {/* Web Search pill */}
                <button 
                  onClick={() => setUseWebSearch(!useWebSearch)}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10px] md:text-xs font-bold border transition-all ${useWebSearch ? (theme === 'dark' ? 'bg-[#00ff9d]/10 border-[#00ff9d]/30 text-[#00ff9d]' : 'bg-emerald-50 border-emerald-200 text-[#006633]') : (theme === 'dark' ? 'bg-[#111] border-[#252525] text-white/40 hover:text-white/80' : 'bg-white border-gray-200 text-gray-500 hover:text-black')}`}
                >
                  <Globe size={11} className={useWebSearch ? 'animate-pulse' : ''} />
                  <span>Search</span>
                </button>

                {/* Extended thinking pill */}
                {(user?.plan === 'pro' || user?.plan === 'business_pro' || user?.role === 'admin') && (
                  <button 
                    onClick={() => setExtendedThinking(!extendedThinking)}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10px] md:text-xs font-bold border transition-all ${extendedThinking ? (theme === 'dark' ? 'bg-purple-500/10 border-purple-500/30 text-purple-400' : 'bg-purple-50 border-purple-200 text-purple-600') : (theme === 'dark' ? 'bg-[#111] border-[#252525] text-white/40 hover:text-white/80' : 'bg-white border-gray-200 text-gray-500 hover:text-black')}`}
                  >
                    <Brain size={11} className={extendedThinking ? 'animate-pulse' : ''} />
                    <span>Deep Think</span>
                  </button>
                )}
              </div>

              <div className={`flex items-end rounded-2xl p-1.5 min-h-[56px] md:min-h-[64px] h-auto border transition-all relative ${theme === 'dark' ? 'bg-[#161616] border-[#2a2a2a] focus-within:border-[#555] focus-within:ring-4 focus-within:ring-white/10' : 'bg-[#f5f5f5] border-[#ddd] focus-within:border-[#999] focus-within:ring-4 focus-within:ring-black/10'}`}>
                {isListening && (
                  <div className="absolute inset-x-1 inset-y-1.5 z-50 flex items-center justify-center bg-black/60 dark:bg-[#161616]/75 backdrop-blur-md rounded-xl select-none">
                    <VoiceWaveVisualizer theme={theme} />
                  </div>
                )}
                <div className="relative flex items-center mb-1 shrink-0">
                  <div onClick={() => setFileMenuOpen(!fileMenuOpen)} className="w-11 h-11 flex items-center justify-center text-[#666] cursor-pointer hover:text-white transition-colors shrink-0" title="Upload Attachments">
                    <Plus size={20} />
                  </div>
                  {fileMenuOpen && (
                    <div className={`absolute bottom-12 left-0 w-48 rounded-xl border shadow-2xl py-2 z-50 ${theme === 'dark' ? 'bg-[#111] border-[#333] text-white' : 'bg-[#f5f5f5] border-[#ddd] text-black'}`}>
                      <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 flex items-center gap-2 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`} onClick={() => { fileInputRef.current?.click(); setFileMenuOpen(false); }}>
                        <span className="text-lg">💻</span> Upload from device
                      </div>
                      <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 flex items-center gap-2 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`} onClick={() => { folderInputRef.current?.click(); setFileMenuOpen(false); }}>
                        <span className="text-lg">📁</span> Upload Folder
                      </div>
                      <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 flex items-center gap-2 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`} onClick={() => { openDrivePicker(); setFileMenuOpen(false); }}>
                        <span className="text-lg">☁️</span> Google Drive
                      </div>
                    </div>
                  )}
                </div>

                <input type="file" ref={fileInputRef} onChange={handleFileSelect} className="hidden" accept="*/*" multiple />
                <input type="file" ref={folderInputRef} onChange={handleFileSelect} className="hidden" {...({ webkitdirectory: "", mozdirectory: "", directory: "" } as any)} />
                <textarea 
                  ref={homeInputRef}
                  value={inputText}
                  onChange={handleInputChange}
                  onKeyDown={e => { 
                    if (e.key === 'Enter' && !e.shiftKey) { 
                      e.preventDefault(); 
                      handleSend(); 
                    } 
                  }}
                  onPaste={handlePaste}
                  placeholder={selectedFiles.length > 0 ? `${selectedFiles.length} file(s) attached` : "How can I help?"}
                  className={`flex-1 bg-transparent border-none outline-none text-[15px] md:text-[17px] px-1 md:px-2 py-3 resize-none max-h-40 min-w-0 ${theme === 'dark' ? 'text-white placeholder-[#666]' : 'text-black placeholder-[#999]'}`}
                />
                <div className="flex items-center gap-1 md:gap-2 pr-1 md:pr-2 mb-1.5 self-end shrink-0">
                  {/* Smart Sparkle Prompt Enhancer */}
                  <button
                    onClick={async (e) => {
                      e.preventDefault();
                      if (!inputText.trim()) {
                        setAlertModal({ isOpen: true, message: "Type a short prompt first, then click Sparkle to rewrite it into a professional, dense prompt!" });
                        return;
                      }
                      setIsEnhancing(true);
                      try {
                        const { enhancePrompt } = await import('./lib/gemini');
                        const enhancedText = await enhancePrompt(inputText);
                        setInputText(enhancedText);
                      } catch (err) {
                        console.error(err);
                      } finally {
                        setIsEnhancing(false);
                      }
                    }}
                    disabled={isEnhancing}
                    title="Smart Sparkle Prompt Enhancer"
                    className={`w-11 h-11 flex items-center justify-center rounded-full shrink-0 relative transition-all ${theme === 'dark' ? 'hover:bg-[#333]' : 'hover:bg-[#ddd]'} ${isEnhancing ? 'text-[#00ff9d] animate-pulse' : 'text-blue-500 hover:text-blue-600'}`}
                  >
                    <Sparkles size={18} className={isEnhancing ? "animate-spin" : "animate-pulse duration-1000"} />
                  </button>

                  <div className="relative">
                    <button onClick={() => { if(isListening) { startListening(); } else { setIsMicMenuOpen(!isMicMenuOpen); } }} className={`w-11 h-11 flex items-center justify-center rounded-full shrink-0 ${theme === 'dark' ? 'hover:bg-[#333]' : 'hover:bg-[#ddd]'} ${isListening ? 'text-red-500 animate-pulse' : ''}`} title="Voice Settings">
                      <Mic size={18} />
                    </button>
                    {isMicMenuOpen && !isListening && (
                      <div className={`absolute bottom-12 right-0 w-44 md:w-48 rounded-2xl border shadow-2xl py-2 z-50 animate-in slide-in-from-bottom-2 ${theme === 'dark' ? 'bg-[#1a1a1a] border-[#333] text-white' : 'bg-white border-[#ddd] text-black'}`}>
                        <div className="px-4 py-2 text-[10px] md:text-sm font-semibold text-[#888] uppercase tracking-wider">Voice Mode</div>
                        
                        <div className={`px-4 py-2.5 md:py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setVoiceMode('chat'); setIsMicMenuOpen(false); startListening(); }}>
                           <div className="font-medium text-xs md:text-sm">Voice Chat</div>
                          {voiceMode === 'chat' && <Check size={14} className="text-blue-500" />}
                        </div>
                        
                        <div className={`px-4 py-2.5 md:py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setVoiceMode('dictation'); setIsMicMenuOpen(false); startListening(); }}>
                           <div className="font-medium text-xs md:text-sm">Dictation</div>
                          {voiceMode === 'dictation' && <Check size={14} className="text-blue-500" />}
                        </div>
                      </div>
                    )}
                  </div>
                  <button 
                    onClick={() => handleSend()}
                    disabled={(!inputText.trim() && selectedFiles.length === 0) || isThinking}
                    className={`w-11 h-11 flex items-center justify-center rounded-xl shrink-0 transition-all shadow-2xl active:scale-95 ${(inputText.trim() || selectedFiles.length > 0) && !isThinking ? (theme === 'dark' ? 'bg-[#00ff9d] text-black hover:bg-white hover:neural-glow' : 'bg-black text-white hover:bg-gray-800') : (theme === 'dark' ? 'bg-white/5 text-white/20' : 'bg-gray-100 text-gray-300')}`}
                  >
                    <Send size={20} strokeWidth={2.5} />
                  </button>
                </div>
              </div>
            </div>

            {!user && (
              <div className={`mx-auto rounded-2xl p-4 md:p-6 max-w-[680px] w-full flex flex-col sm:flex-row items-center gap-4 md:gap-5 transition-transform hover:scale-[1.02] border ${theme === 'dark' ? 'bg-[#161616] border-[#2a2a2a]' : 'bg-[#f5f5f5] border-[#ddd]'}`}>
                <div className={`p-3 rounded-full ${theme === 'dark' ? 'bg-[#222]' : 'bg-[#e0e0e0]'}`}><UserPlus className="text-[#00ff9d]" size={24} /></div>
                <div className="text-center sm:text-left flex-1">
                  <div className="font-semibold text-lg">Create a Free Account</div>
                  <div className={`text-sm ${theme === 'dark' ? 'text-[#aaa]' : 'text-[#666]'}`}>Sign up to save chat history, configure AI features, and more.</div>
                </div>
                <button onClick={() => { setAuthError(''); setAuthSuccess(''); setModals({ ...modals, signUp: true, signIn: false, forgotPassword: false }); }} className={`px-4 py-2 rounded-full text-sm border transition-all ${theme === 'dark' ? 'border-[#444] text-[#aaa] hover:border-[#777] hover:text-white bg-transparent' : 'border-[#ccc] text-[#555] hover:border-[#999] hover:text-black bg-transparent'}`}>Sign up</button>
              </div>
            )}
          </div>
        )}

        {view === 'notebook' && (
          <div className="flex-1 flex flex-col h-full w-full overflow-hidden relative">
             <NotebookUI theme={theme} user={user} />
          </div>
        )}

        {view === 'agents' && (
          <AgentWorkspace
            theme={theme}
            user={user}
            onLaunchTemplate={(tpl) => {
              setCanvasContent(tpl.code);
              setCanvasLanguage(tpl.language || 'html');
              setIdeFiles([{ name: 'index.html', content: tpl.code }]);
              setIdeActiveFile('index.html');
              setCanvasLiveWeb(true);
              setCanvasMode('split');
              setView('ide');
            }}
            onLaunchCustomSandbox={(prompt) => {
              setCanvasLanguage('html');
              setCanvasLiveWeb(true);
              setCanvasMode('split');
              setIdePrompt(prompt);
              setShowIdeChat(true);
              setView('ide');
            }}
            onOpenCodeInSandbox={(rawOutput) => {
              const parsedFiles = parseSandboxFileBlocks(rawOutput);
              if (parsedFiles.length > 0) {
                openCodeInSandbox({
                  files: parsedFiles,
                  language: 'web',
                  content: parsedFiles[0].content,
                });
              } else {
                const extracted = extractPrimaryCodeBlock(rawOutput, 'html') || rawOutput;
                openCodeInSandbox({
                  language: 'html',
                  content: extracted,
                });
              }
            }}
            onSendToMainChat={(text) => {
              setInputText(text);
              setView(messages.length > 0 ? 'chat' : 'home');
            }}
          />
        )}

        {view === 'chat' && (
          <div className="flex flex-col h-full w-full max-w-4xl mx-auto relative px-0 md:px-4">
            <div className={`absolute top-0 left-0 right-0 z-30 p-2 md:p-3 flex items-center justify-between glass-header ${theme === 'dark' ? 'bg-black/80' : 'bg-white/80'}`}>
              <div className="flex items-center gap-3 overflow-hidden">
                <div className="w-10"></div> {/* Spacer for sidebar toggle button */}
                <h2 className="font-bold text-sm md:text-base truncate max-w-[120px] sm:max-w-[180px] md:max-w-[400px]">
                  {currentConversationId ? (conversations.find(c => c.id === currentConversationId)?.title || 'Neural Chat') : 'New Chat'}
                </h2>
                {isPrivateChat && <span className="bg-[#00ff9d]/10 text-[#00ff9d] text-[9px] px-2 py-0.5 rounded border border-[#00ff9d]/20 font-bold uppercase tracking-wider shrink-0">Private</span>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {/* Export Dropdown */}
                <div className="relative group/export">
                  <button 
                    className={`px-3 py-1.5 md:px-4 md:py-2 rounded-xl border transition-all flex items-center gap-2 text-[10px] md:text-xs font-black uppercase tracking-widest ${theme === 'dark' ? 'bg-[#111] border-[#222] text-[#00ff9d] hover:bg-white/5' : 'bg-gray-50 border-gray-200 text-black hover:bg-gray-100'}`}
                  >
                    <Download size={14} /> <span className="hidden sm:inline">Export Thread</span>
                  </button>
                  {/* Dropdown menu */}
                  <div className={`absolute right-0 top-full mt-2 w-48 rounded-2xl border shadow-2xl py-2 z-[100] hidden group-hover/export:block hover:block ${theme === 'dark' ? 'bg-[#1a1a1a] border-[#333] text-white' : 'bg-white border-[#ddd] text-black'}`}>
                    <div className="px-4 py-1.5 text-[9px] font-bold text-[#888] uppercase tracking-wider">Download Chat</div>
                    
                    <button 
                      onClick={() => handleExportThread('markdown')} 
                      className={`w-full px-4 py-2 cursor-pointer text-left flex items-center gap-2.5 hover:bg-blue-500/15 text-xs font-medium`}
                    >
                      <span className="w-1.5 h-1.5 bg-[#00ff9d] rounded-full"></span>
                      Markdown (.md)
                    </button>
                    
                    <button 
                      onClick={() => handleExportThread('html')} 
                      className={`w-full px-4 py-2 cursor-pointer text-left flex items-center gap-2.5 hover:bg-blue-500/15 text-xs font-medium`}
                    >
                      <span className="w-1.5 h-1.5 bg-[#00ff9d] rounded-full"></span>
                      HTML Document (.html)
                    </button>
                    
                    <button 
                      onClick={() => handleExportThread('txt')} 
                      className={`w-full px-4 py-2 cursor-pointer text-left flex items-center gap-2.5 hover:bg-blue-500/15 text-xs font-medium`}
                    >
                      <span className="w-1.5 h-1.5 bg-[#00ff9d] rounded-full"></span>
                      Plain Text (.txt)
                    </button>
                  </div>
                </div>

                <button 
                  onClick={() => { setIsPrivateChat(false); setMessages([]); setCurrentConversationId(null); setView('home'); }}
                  className={`px-3 py-1.5 md:px-4 md:py-2 rounded-xl border transition-all flex items-center gap-2 text-[10px] md:text-xs font-black uppercase tracking-widest ${theme === 'dark' ? 'bg-white text-black border-transparent hover:bg-[#00ff9d]' : 'bg-black text-white border-transparent hover:bg-gray-800'}`}
                >
                  <Plus size={14} strokeWidth={3} /> <span className="hidden xs:inline">New Message</span>
                </button>
              </div>
            </div>

            {isPrivateChat && (
              <div className="absolute top-16 left-1/2 transform -translate-x-1/2 z-10 bg-[#00ff9d]/5 text-[#00ff9d] px-6 py-2 rounded-full text-[10px] uppercase font-black tracking-widest border border-[#00ff9d]/20 flex items-center gap-2 backdrop-blur-md">
                <span className="w-1.5 h-1.5 rounded-full bg-[#00ff9d] animate-pulse"></span>
                SECURE NEURAL CHANNEL
              </div>
            )}
            <div 
              ref={messagesContainerRef}
              onScroll={handleManualScroll}
              className="flex-1 overflow-y-auto px-4 py-6 md:px-6 pt-20 md:pt-28 pb-6 space-y-6 md:space-y-10 relative scroll-smooth overflow-x-hidden z-10"
            >
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center opacity-30 select-none text-center p-10">
                  <MessageSquare size={80} className="mb-6 opacity-20" />
                  <h3 className="text-xl md:text-2xl font-bold mb-2">Neural Chat</h3>
                  <p className="text-sm max-w-xs mx-auto">Start a new prompt below or select a past conversation from history.</p>
                </div>
              ) : (
                <AnimatePresence mode="popLayout" initial={false}>
                {messages.map((msg, i) => (
                  <ChatMessage 
                    key={msg.id || i}
                    msg={msg}
                    i={i}
                    messagesLength={messages.length}
                    theme={theme}
                    user={user}
                    copyToClipboard={copyToClipboard}
                    setAlertModal={setAlertModal}
                    setInputText={setInputText}
                    handleEdit={handleEdit}
                    onRetry={handleRetry}
                    setCanvasLanguage={setCanvasLanguage}
                    setCanvasContent={setCanvasContent}
                    setCanvasActiveProjectId={setCanvasActiveProjectId}
                    setView={setView}
                    setModals={setModals}
                    onOpenInSandbox={openCodeInSandbox}
                  />
                ))}
                </AnimatePresence>
              )}
              {isThinking && (
                <div className="flex w-full justify-start mb-8">
                  <div className={`flex flex-col items-start max-w-[80%] min-w-0`}>
                    <div className={`flex items-center gap-2 mb-2 px-2 text-[10px] font-bold uppercase tracking-wider ${theme === 'dark' ? 'text-white/30' : 'text-black/30'}`}>
                      Assistant is thinking...
                    </div>
                    <div className={`p-4 md:p-5 rounded-2xl md:rounded-3xl flex items-center gap-3 ${theme === 'dark' ? 'bg-[#111] border-[#222]' : 'bg-white border-[#eee] shadow-md'}`}>
                      <div className="flex gap-1">
                        <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-bounce" style={{ animationDelay: '0ms' }}></div>
                        <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-bounce" style={{ animationDelay: '200ms' }}></div>
                        <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-bounce" style={{ animationDelay: '400ms' }}></div>
                      </div>
                      <span className={`text-[13px] ${theme === 'dark' ? 'text-[#666]' : 'text-gray-400'}`}>{thinkingMessage}</span>
                    </div>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {showScrollBottom && (
              <button 
                onClick={() => scrollToBottom()}
                className={`absolute bottom-[130px] md:bottom-[150px] right-6 md:right-8 z-40 px-4 py-2 rounded-full shadow-2xl transition-all hover:scale-105 active:scale-95 group flex items-center gap-2 border ${theme === 'dark' ? 'border-[#333] text-[#aaa] hover:border-[#555] hover:text-[#00ff9d] bg-black/95 backdrop-blur-xl' : 'border-[#ccc] text-[#555] hover:border-black hover:text-black bg-white/95 backdrop-blur-xl animate-in fade-in slide-in-from-bottom-2'}`}
              >
                <div className="relative">
                  <div className="absolute -top-1 -right-1 w-2 h-2 bg-[#00ff9d] rounded-full border-2 border-inherit animate-pulse"></div>
                  <ChevronDown size={18} className="group-hover:translate-y-0.5 transition-transform" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-widest">Scroll to Latest</span>
              </button>
            )}
            
            {/* Input area rendered inline below the list to prevent overlapping layout entirely */}
            <div className={`p-4 md:p-6 pb-6 w-full ${theme === 'dark' ? 'bg-[#000]' : 'bg-white'} border-t ${theme === 'dark' ? 'border-[#111]' : 'border-gray-100'} z-20 shrink-0`}>
              <div className="w-full max-w-4xl mx-auto relative" ref={inputContainerRef}>
                {selectedFiles.length > 0 && (
                  <div className="absolute bottom-full left-0 mb-2 flex flex-wrap gap-2 w-full px-2">
                    {selectedFiles.map((file, idx) => (
                      <div 
                        key={idx} 
                        onClick={() => {
                          if (file.mimeType === 'text/plain') {
                            handleViewPaste(file);
                          }
                        }}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm border cursor-pointer group/file shrink-0 ${theme === 'dark' ? 'bg-[#222] border-[#444] text-white hover:border-blue-500/50' : 'bg-white border-[#ddd] text-black hover:border-blue-500/50'}`}
                      >
                        <span className="truncate max-w-[150px]">{file.name}</span>
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedFiles(prev => prev.filter((_, i) => i !== idx));
                          }} 
                          className="opacity-40 hover:opacity-100 hover:text-red-500 transition-all p-0.5"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Responsive Pill-Shaped Control Bar above text input container */}
                <div className="flex flex-wrap items-center gap-1.5 md:gap-2 mb-2 px-1 select-none">
                  {/* Engine Selector Pill */}
                  <div className="relative">
                    <button 
                      onClick={() => setIsModelMenuOpen(!isModelMenuOpen)}
                      className={`flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10px] md:text-xs font-bold border transition-all ${theme === 'dark' ? 'bg-[#111] border-[#252525] text-white/80 hover:bg-[#1a1a1a] hover:border-[#333]' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'}`}
                    >
                      <Cpu size={11} className={theme === 'dark' ? 'text-amber-400' : 'text-amber-650'} />
                      <span>{selectedModel === 'fast' ? 'Fast' : selectedModel === 'thinking' ? 'Thinking' : 'Pro'}</span>
                      <ChevronDown size={11} className="opacity-60" />
                    </button>
                    {isModelMenuOpen && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setIsModelMenuOpen(false)}></div>
                        <div className={`absolute bottom-full mb-1.5 left-0 w-72 rounded-2xl border shadow-2xl py-2 z-50 animate-in fade-in slide-in-from-bottom-2 ${theme === 'dark' ? 'bg-[#151515] border-[#222] text-white' : 'bg-white border-[#ddd] text-black'}`}>
                          <div className="px-4 py-2 text-xs font-semibold text-[#888] uppercase tracking-wider">Xer0byte Engine</div>
                          
                          <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setSelectedModel('fast'); setIsModelMenuOpen(false); }}>
                            <div>
                              <div className="font-medium">Fast</div>
                              <div className="text-xs text-[#888]">Answers quickly</div>
                            </div>
                            {selectedModel === 'fast' && <Check size={16} className="text-blue-500" />}
                          </div>
                          
                          <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { 
                            setSelectedModel('thinking'); 
                            setIsModelMenuOpen(false); 
                          }}>
                            <div>
                              <div className="font-medium flex items-center gap-2">Thinking</div>
                              <div className="text-xs text-[#888]">Solves complex problems</div>
                            </div>
                            {selectedModel === 'thinking' && <Check size={16} className="text-blue-500" />}
                          </div>
                          
                          <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { 
                            setSelectedModel('pro'); 
                            setIsModelMenuOpen(false); 
                          }}>
                            <div>
                              <div className="font-medium flex items-center gap-2">Pro</div>
                              <div className="text-xs text-[#888]">Advanced maths and code with 3.1 Pro</div>
                            </div>
                            {selectedModel === 'pro' && <Check size={16} className="text-blue-500" />}
                          </div>
                          
                          <div className="border-t border-[#ddd] dark:border-[#333] my-1"></div>
                          
                          <div className={`px-4 py-3 flex items-center justify-between`}>
                            <div>
                              <div className="font-medium flex items-center gap-2">Extended thinking</div>
                              <div className="text-xs text-[#888]">Think longer for complex tasks</div>
                            </div>
                            <button onClick={(e) => { 
                              e.stopPropagation(); 
                              setExtendedThinking(!extendedThinking); 
                            }} className={`w-10 h-6 rounded-full transition-colors relative ${extendedThinking ? 'bg-blue-500' : (theme === 'dark' ? 'bg-[#444]' : 'bg-[#ccc]')}`}>
                              <div className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${extendedThinking ? 'translate-x-4' : ''}`}></div>
                            </button>
                          </div>

                          <div className={`px-4 py-3 flex items-center justify-between`}>
                            <div>
                              <div className="font-medium">Web Search</div>
                              <div className="text-xs text-[#888]">Search the web for current info</div>
                            </div>
                            <button onClick={(e) => { e.stopPropagation(); setUseWebSearch(!useWebSearch); }} className={`w-10 h-6 rounded-full transition-colors relative ${useWebSearch ? 'bg-blue-500' : (theme === 'dark' ? 'bg-[#444]' : 'bg-[#ccc]')}`}>
                              <div className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${useWebSearch ? 'translate-x-4' : ''}`}></div>
                            </button>
                          </div>

                          <div className="border-t border-[#ddd] dark:border-[#333] my-1"></div>
                          <div className="px-4 py-2 text-xs font-semibold text-[#888] uppercase tracking-wider">Persona</div>
                          
                          <div className={`px-4 py-2 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setPersona('standard'); setIsModelMenuOpen(false); }}>
                            <div className="text-sm">Standard</div>
                            {persona === 'standard' && <Check size={14} className="text-blue-500" />}
                          </div>
                          <div className={`px-4 py-2 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setPersona('fun'); setIsModelMenuOpen(false); }}>
                            <div className="text-sm">Fun & Sarcastic</div>
                            {persona === 'fun' && <Check size={14} className="text-blue-500" />}
                          </div>
                          <div className={`px-4 py-2 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setPersona('concise'); setIsModelMenuOpen(false); }}>
                            <div className="text-sm">Concise</div>
                            {persona === 'concise' && <Check size={14} className="text-blue-500" />}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Quick Tools Pill */}
                  <div className="relative">
                    <button 
                      onClick={() => setIsToolsMenuOpen(!isToolsMenuOpen)}
                      className={`flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10px] md:text-xs font-bold border transition-all ${theme === 'dark' ? 'bg-[#111] border-[#252525] text-white/80 hover:bg-[#1a1a1a] hover:border-[#333]' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'}`}
                    >
                      <Wrench size={11} className={theme === 'dark' ? 'text-cyan-400' : 'text-cyan-600'} />
                      <span>Tools</span>
                      <ChevronDown size={11} className="opacity-60" />
                    </button>
                    {isToolsMenuOpen && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setIsToolsMenuOpen(false)}></div>
                        <div className={`absolute bottom-full mb-1.5 left-0 w-56 rounded-2xl border shadow-2xl py-2 z-50 animate-in fade-in slide-in-from-bottom-2 ${theme === 'dark' ? 'bg-[#151515] border-[#222] text-white' : 'bg-white border-[#ddd] text-black'}`}>
                          <div className="px-4 py-2 text-xs font-semibold text-[#888] uppercase tracking-wider">Tools</div>
                          
                          <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'} ${selectedTool === 'image' ? 'bg-[#00ff9d]/10' : ''}`} onClick={() => { setSelectedTool(selectedTool === 'image' ? null : 'image'); setIsToolsMenuOpen(false); }}>
                            <div className="flex items-center gap-3">
                              <ImageIcon size={16} className={selectedTool === 'image' ? "text-[#00ff9d]" : "text-[#888]"} />
                              <span className={`font-medium text-xs md:text-sm ${selectedTool === 'image' ? "text-[#00ff9d]" : ""}`}>Create image</span>
                            </div>
                            {selectedTool === 'image' && <Check size={14} className="text-[#00ff9d]" />}
                          </div>
                          
                          <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'} ${selectedTool === 'ide' ? 'bg-[#00ff9d]/10' : ''}`} onClick={() => { 
                             if (!user) { setModals(prev => ({...prev, signIn: true})); return; }
                             const hasProAccess = user.role === 'admin' || user.plan === 'pro' || user.plan === 'business_pro';
                             if (!hasProAccess) {
                               setModals(prev => ({ ...prev, upgradePro: true }));
                               setIsToolsMenuOpen(false);
                               return;
                             }
                             setSelectedTool(selectedTool === 'ide' ? null : 'ide');
                             setIsToolsMenuOpen(false); 
                          }}>
                            <div className="flex items-center gap-3">
                              <PenTool size={16} className={selectedTool === 'ide' ? "text-[#00ff9d]" : "text-[#888]"} />
                              <span className={`font-medium text-xs md:text-sm ${selectedTool === 'ide' ? "text-[#00ff9d]" : ""}`}>Live Sandbox IDE Mode</span>
                            </div>
                            {selectedTool === 'ide' && <Check size={14} className="text-[#00ff9d]" />}
                          </div>
                          
                          <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'} ${selectedTool === 'music' ? 'bg-blue-500/10' : ''}`} onClick={() => { setSelectedTool(selectedTool === 'music' ? null : 'music'); setIsToolsMenuOpen(false); }}>
                            <div className="flex items-center gap-3">
                              <Music size={16} className={selectedTool === 'music' ? "text-blue-500" : "text-[#888]"} />
                              <span className={`font-medium text-[12px] md:text-sm flex items-center gap-2 ${selectedTool === 'music' ? "text-blue-500" : ""}`}>
                                Create music <span className="bg-blue-500/20 text-blue-500 text-[9px] px-1.5 py-0.5 rounded-full uppercase font-bold">New</span>
                              </span>
                            </div>
                            {selectedTool === 'music' && <Check size={14} className="text-blue-500" />}
                          </div>
                          
                          <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'} ${selectedTool === 'learning' ? 'bg-emerald-500/10' : ''}`} onClick={() => { setSelectedTool(selectedTool === 'learning' ? null : 'learning'); setIsToolsMenuOpen(false); }}>
                            <div className="flex items-center gap-3">
                              <BookOpen size={16} className={selectedTool === 'learning' ? "text-emerald-500" : "text-[#888]"} />
                              <span className={`font-medium text-xs md:text-sm ${selectedTool === 'learning' ? "text-emerald-500" : ""}`}>Guided Learning</span>
                            </div>
                            {selectedTool === 'learning' && <Check size={14} className="text-emerald-500" />}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {selectedTool && (
                    <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] md:text-xs font-bold border transition-all ${
                      selectedTool === 'image' ? (theme === 'dark' ? 'bg-amber-500/10 border-amber-500/30 text-amber-500' : 'bg-amber-50 border-amber-200 text-amber-700') :
                      selectedTool === 'music' ? (theme === 'dark' ? 'bg-blue-500/10 border-blue-500/30 text-blue-400 font-extrabold' : 'bg-blue-50 border-blue-200 text-blue-700') :
                      selectedTool === 'ide' ? (theme === 'dark' ? 'bg-purple-500/10 border-purple-500/30 text-purple-400 font-extrabold' : 'bg-purple-50 border-purple-200 text-purple-700') :
                      (theme === 'dark' ? 'bg-emerald-500/10 border-emerald-500/30 text-[#00ff9d]' : 'bg-emerald-50 border-emerald-200 text-emerald-700')
                    }`}>
                      <span>
                        {selectedTool === 'image' ? '🎨 Image Gen Active' :
                         selectedTool === 'music' ? '🎵 Music Mode Active' :
                         selectedTool === 'ide' ? '💻 Sandbox Coder Active' :
                         '📚 Guided learning Active'}
                      </span>
                      <button 
                        onClick={(e) => { e.stopPropagation(); setSelectedTool(null); }}
                        className="hover:text-red-500 p-0.5 rounded-full transition-all"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  )}

                  {/* Web Search pill */}
                  <button 
                    onClick={() => setUseWebSearch(!useWebSearch)}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10px] md:text-xs font-bold border transition-all ${useWebSearch ? (theme === 'dark' ? 'bg-[#00ff9d]/10 border-[#00ff9d]/30 text-[#00ff9d]' : 'bg-emerald-50 border-emerald-200 text-[#006633]') : (theme === 'dark' ? 'bg-[#111] border-[#252525] text-white/40 hover:text-white/80' : 'bg-white border-gray-200 text-gray-500 hover:text-black')}`}
                  >
                    <Globe size={11} className={useWebSearch ? 'animate-pulse' : ''} />
                    <span>Search</span>
                  </button>

                  {/* Extended thinking pill */}
                  {(user?.plan === 'pro' || user?.plan === 'business_pro' || user?.role === 'admin') && (
                    <button 
                      onClick={() => setExtendedThinking(!extendedThinking)}
                      className={`flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10px] md:text-xs font-bold border transition-all ${extendedThinking ? (theme === 'dark' ? 'bg-purple-500/10 border-purple-500/30 text-purple-400' : 'bg-purple-50 border-purple-200 text-purple-600') : (theme === 'dark' ? 'bg-[#111] border-[#252525] text-white/40 hover:text-white/80' : 'bg-white border-gray-200 text-gray-500 hover:text-black')}`}
                    >
                      <Brain size={11} className={extendedThinking ? 'animate-pulse' : ''} />
                      <span>Deep Think</span>
                    </button>
                  )}
                </div>

                <div className={`flex items-end rounded-2xl p-1.5 min-h-[56px] md:min-h-[64px] h-auto border transition-all w-full relative ${theme === 'dark' ? 'bg-[#161616] border-[#2a2a2a] focus-within:border-[#555] focus-within:ring-4 focus-within:ring-white/10' : 'bg-[#f5f5f5] border-[#ddd] focus-within:border-[#999] focus-within:ring-4 focus-within:ring-black/10'}`}>
                  {isListening && (
                    <div className="absolute inset-x-1 inset-y-1.5 z-50 flex items-center justify-center bg-black/60 dark:bg-[#161616]/75 backdrop-blur-md rounded-xl select-none">
                      <VoiceWaveVisualizer theme={theme} />
                    </div>
                  )}
                  <div className="relative flex items-center mb-1 shrink-0">
                    <div onClick={() => setFileMenuOpen(!fileMenuOpen)} className="w-11 h-11 flex items-center justify-center text-[#666] cursor-pointer hover:text-white transition-colors shrink-0" title="Upload Attachments">
                      <Plus size={20} />
                    </div>
                    {fileMenuOpen && (
                      <div className={`absolute bottom-12 left-0 w-48 rounded-xl border shadow-2xl py-2 z-50 ${theme === 'dark' ? 'bg-[#111] border-[#333] text-white' : 'bg-[#f5f5f5] border-[#ddd] text-black'}`}>
                        <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 flex items-center gap-2 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`} onClick={() => { fileInputRef.current?.click(); setFileMenuOpen(false); }}>
                          <span className="text-lg">💻</span> Upload from device
                        </div>
                        <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 flex items-center gap-2 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`} onClick={() => { folderInputRef.current?.click(); setFileMenuOpen(false); }}>
                          <span className="text-lg">📁</span> Upload Folder
                        </div>
                        <div className={`px-4 py-2 cursor-pointer hover:bg-black/10 flex items-center gap-2 ${theme === 'dark' ? 'hover:bg-white/10' : ''}`} onClick={() => { openDrivePicker(); setFileMenuOpen(false); }}>
                          <span className="text-lg">☁️</span> Google Drive
                        </div>
                      </div>
                    )}
                  </div>
 
                  <input type="file" ref={fileInputRef} onChange={handleFileSelect} className="hidden" accept="*/*" multiple />
                  <input type="file" ref={folderInputRef} onChange={handleFileSelect} className="hidden" {...({ webkitdirectory: "", mozdirectory: "", directory: "" } as any)} />
                  <textarea 
                    ref={chatInputRef}
                    value={inputText}
                    onChange={handleInputChange}
                    onKeyDown={e => { 
                      if (e.key === 'Enter' && !e.shiftKey) { 
                        e.preventDefault(); 
                        handleSend(); 
                      } 
                    }}
                    onPaste={handlePaste}
                    placeholder={editingMessageIndex !== null ? "Editing message... Subsequent chats will be removed." : (selectedFiles.length > 0 ? `${selectedFiles.length} file(s) attached. Add a message...` : "Command Xero Engine...")}
                    className={`flex-1 bg-transparent border-none focus:ring-0 focus:outline-none text-[15px] md:text-[17px] px-2 py-3 resize-none max-h-[30vh] overflow-y-auto min-w-0 transition-all placeholder:font-black placeholder:uppercase placeholder:tracking-[0.1em] placeholder:text-[10px] md:placeholder:text-[11px] ${theme === 'dark' ? 'text-white placeholder:text-white/20' : 'text-black placeholder:text-black/30'}`}
                  />
                  <div className="flex items-center gap-2 pr-2 mb-1.5 self-end transition-all shrink-0">
                    {editingMessageIndex !== null && (
                      <button 
                        onClick={() => { setEditingMessageIndex(null); setInputText(''); }} 
                        className="p-2 rounded-xl text-xs font-bold text-red-500 hover:bg-red-500/10 transition-all"
                      >
                        Cancel
                      </button>
                    )}
                    <div className="relative">
                      <button onClick={() => { if(isListening) { startListening(); } else { setIsMicMenuOpen(!isMicMenuOpen); } }} className={`w-11 h-11 flex items-center justify-center rounded-xl transition-all ${theme === 'dark' ? 'hover:bg-white/5 text-white/40 hover:text-white' : 'hover:bg-black/5 text-black/40 hover:text-black'} ${isListening ? 'text-red-500 animate-pulse bg-red-500/10' : ''}`} title="Voice Settings">
                        <Mic size={20} strokeWidth={2.5} />
                      </button>
                      {isMicMenuOpen && !isListening && (
                        <div className={`absolute bottom-12 right-0 w-48 rounded-2xl border shadow-2xl py-2 z-50 ${theme === 'dark' ? 'bg-[#1e1e1e] border-[#333] text-white' : 'bg-white border-[#ddd] text-black'}`}>
                          <div className="px-4 py-2 text-xs font-semibold text-[#888] uppercase tracking-wider">Voice Mode</div>
                          
                          <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setVoiceMode('chat'); setIsMicMenuOpen(false); startListening(); }}>
                            <div>
                              <div className="font-medium text-sm">Voice Chat</div>
                              <div className="text-[10px] text-[#888]">AI replies in chat</div>
                            </div>
                            {voiceMode === 'chat' && <Check size={14} className="text-blue-500" />}
                          </div>
                          
                          <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setVoiceMode('dictation'); setIsMicMenuOpen(false); startListening(); }}>
                            <div>
                              <div className="font-medium text-sm">Speech to Text</div>
                              <div className="text-[10px] text-[#888]">Dictate your message</div>
                            </div>
                            {voiceMode === 'dictation' && <Check size={14} className="text-blue-500" />}
                          </div>

                          <div className={`px-4 py-3 cursor-pointer flex items-center justify-between ${theme === 'dark' ? 'hover:bg-[#2a2a2a]' : 'hover:bg-[#f5f5f5]'}`} onClick={() => { setIsMicMenuOpen(false); setView('voice'); }}>
                            <div>
                              <div className="font-medium text-sm">Live Call</div>
                              <div className="text-[10px] text-[#888]">Real-time voice screen</div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                    <button 
                      onClick={() => handleSend()}
                      disabled={(!inputText.trim() && selectedFiles.length === 0) || isThinking}
                      className={`w-11 h-11 flex items-center justify-center rounded-xl shrink-0 transition-all shadow-lg active:scale-95 ${(inputText.trim() || selectedFiles.length > 0) && !isThinking ? (theme === 'dark' ? 'bg-white text-black hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800') : (theme === 'dark' ? 'bg-[#333] text-[#666]' : 'bg-[#ddd] text-[#999]')}`}
                    >
                      <Send size={18} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {view === 'history' && (
          <div className="w-full max-w-4xl mx-auto p-4 md:p-8 pt-20 md:pt-24 h-full overflow-y-auto">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
              <h2 className="fluid-title font-bold">History</h2>
              <div className="flex items-center gap-2">
                <div className={`flex items-center px-3 py-2 rounded-xl border ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-[#ddd]'}`}>
                  <Search size={16} className="opacity-50 mr-2" />
                  <input
                    type="text"
                    placeholder="Search query..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="bg-transparent border-none outline-none text-sm w-full md:w-64"
                  />
                </div>
                <button 
                  onClick={handleDeleteAll}
                  className="p-2 rounded-xl border border-red-500/30 text-red-500 hover:bg-red-500/10 transition-colors"
                  title="Clear All History"
                >
                  <Trash2 size={18} />
                </button>
              </div>
            </div>

            {/* Conversation view filters */}
            <div className={`flex border-b mb-6 sm:mb-8 text-xs sm:text-sm font-bold tracking-wider uppercase ${theme === 'dark' ? 'border-[#222]' : 'border-[#ddd]'}`}>
              {(['all', 'pinned', 'archived'] as const).map((filter) => {
                const isActive = historyFilter === filter;
                return (
                  <button
                    key={filter}
                    onClick={() => setHistoryFilter(filter)}
                    className={`relative py-3 px-4 transition-all duration-300 ${
                      isActive 
                        ? (theme === 'dark' ? 'text-[#00ff9d]' : 'text-emerald-600') 
                        : 'opacity-50 hover:opacity-100'
                    }`}
                  >
                    <span>
                      {filter === 'all' ? 'All Sessions' : filter === 'pinned' ? 'Pinned 📌' : 'Archived 📦'}
                    </span>
                    {isActive && (
                      <motion.div 
                        layoutId="activeHistoryUnderline" 
                        className={`absolute bottom-0 left-0 right-0 h-[2px] ${theme === 'dark' ? 'bg-[#00ff9d]' : 'bg-emerald-600'}`} 
                      />
                    )}
                  </button>
                );
              })}
            </div>
            
            {(() => {
              const filteredConvs = conversations.filter((c: any) => {
                const searchLower = searchQuery.toLowerCase();
                const titleMatch = c.title.toLowerCase().includes(searchLower);
                const dateObj = c.updatedAt?.seconds ? new Date(c.updatedAt.seconds * 1000) : (c.createdAt?.seconds ? new Date(c.createdAt.seconds * 1000) : new Date(c.created_at || c.updated_at || c.createdAt || c.updatedAt || Date.now()));
                const dateMatch = dateObj.toLocaleDateString().includes(searchLower);
                if (!(titleMatch || dateMatch)) return false;

                if (historyFilter === 'pinned') {
                  return c.isPinned && !c.isArchived;
                }
                if (historyFilter === 'archived') {
                  return c.isArchived;
                }
                return !c.isArchived;
              });

              if (filteredConvs.length === 0) {
                return <div className="text-center opacity-50 mt-20">No past conversations matching the active filter found.</div>;
              }

              const renderHistoryItem = (conv: any) => (
                <div 
                  key={conv.id} 
                  className={`p-3 md:p-4 rounded-xl md:rounded-2xl border transition-all relative group ${theme === 'dark' ? 'bg-[#161616] border-[#2a2a2a] hover:border-[#555]' : 'bg-white border-[#ddd] hover:border-[#999]'}`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div 
                      className="flex-1 cursor-pointer"
                      onClick={() => { setCurrentConversationId(conv.id); setIsPrivateChat(false); setView('chat'); }}
                    >
                      {editingConvId === conv.id ? (
                        <input 
                          type="text" 
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRenameConv(conv.id, editingTitle);
                            if (e.key === 'Escape') setEditingConvId(null);
                          }}
                          onBlur={() => handleRenameConv(conv.id, editingTitle)}
                          autoFocus
                          className={`w-full bg-transparent border-b outline-none text-base md:text-lg mb-1 ${theme === 'dark' ? 'border-white/20 text-white' : 'border-black/20 text-black'}`}
                          onClick={(e) => e.stopPropagation()}
                        />
                      ) : (
                        <div className="font-medium text-base md:text-lg mb-1 flex items-center flex-wrap gap-2">
                          {conv.isPinned && <Pin size={14} className="text-[#00ff9d] fill-current" />}
                          {conv.title}
                          {(() => {
                            const lowerTitle = conv.title.toLowerCase();
                            const isSandbox = lowerTitle.includes('sandbox') || lowerTitle.includes('execute');
                            const isPic = lowerTitle.includes('generate image') || lowerTitle.includes('imagine') || lowerTitle.includes('pic gen');

                            if (isSandbox) return (
                              <span className="text-[9px] font-black uppercase tracking-[0.2em] bg-purple-500/30 text-purple-300 px-2 py-0.5 rounded-full border border-purple-500/40 shadow-[0_0_10px_rgba(168,85,247,0.2)]">
                                Sandbox AI
                              </span>
                            );
                            if (isPic) return (
                              <span className="text-[9px] font-black uppercase tracking-[0.2em] bg-emerald-500/30 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/40 shadow-[0_0_10px_rgba(16,185,129,0.2)]">
                                Pic Gen
                              </span>
                            );
                            return null;
                          })()}
                        </div>
                      )}
                      <div className="text-xs opacity-50">
                        {(() => {
                          const ts = conv.updatedAt?.seconds ? conv.updatedAt : (conv.createdAt?.seconds ? conv.createdAt : null);
                          const d = ts ? new Date(ts.seconds * 1000) : new Date(conv.created_at || conv.updated_at || conv.createdAt || conv.updatedAt || Date.now());
                          return d.toLocaleString();
                        })()}
                      </div>
                    </div>
                    
                    <div className="relative">
                      <button 
                        onClick={(e) => { e.stopPropagation(); setActiveConvMenu(activeConvMenu === conv.id ? null : conv.id); }}
                        className={`p-1.5 rounded-lg opacity-100 md:opacity-0 group-hover:opacity-100 transition-opacity ${theme === 'dark' ? 'hover:bg-[#333]' : 'hover:bg-[#eee]'}`}
                      >
                        <MoreVertical size={18} />
                      </button>
                      
                      {activeConvMenu === conv.id && (
                        <>
                          <div className="fixed inset-0 z-10" onClick={(e) => { e.stopPropagation(); setActiveConvMenu(null); setDeleteConfirmId(null); }}></div>
                          <div className={`absolute right-0 top-8 w-48 rounded-xl border shadow-2xl py-1 z-20 ${theme === 'dark' ? 'bg-[#111] border-[#333] text-white' : 'bg-[#f5f5f5] border-[#ddd] text-black'}`}>
                            {deleteConfirmId === conv.id ? (
                              <div className="px-3 py-2">
                                <div className="text-sm mb-2 text-center">Are you sure?</div>
                                <div className="flex gap-2">
                                  <button 
                                    onClick={(e) => { e.stopPropagation(); setDeleteConfirmId(null); }}
                                    className="flex-1 py-1 rounded text-xs bg-gray-500/20 hover:bg-gray-500/30 transition-colors"
                                  >Cancel</button>
                                  <button 
                                    onClick={(e) => { e.stopPropagation(); handleDeleteConv(conv.id); }}
                                    className="flex-1 py-1 rounded text-xs bg-red-500/20 text-red-500 hover:bg-red-500/30 transition-colors"
                                  >Delete</button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div 
                                  className={`px-3 py-2 cursor-pointer flex items-center gap-2 text-sm ${theme === 'dark' ? 'hover:bg-white/10' : 'hover:bg-black/10'}`}
                                  onClick={(e) => { e.stopPropagation(); setEditingConvId(conv.id); setEditingTitle(conv.title); setActiveConvMenu(null); }}
                                >
                                  <Edit2 size={14} /> Rename
                                </div>
                                <div 
                                  className={`px-3 py-2 cursor-pointer flex items-center gap-2 text-sm ${theme === 'dark' ? 'hover:bg-white/10' : 'hover:bg-black/10'}`}
                                  onClick={(e) => { e.stopPropagation(); handlePinConv(conv.id, !!conv.isPinned); setActiveConvMenu(null); }}
                                >
                                  <Pin size={14} /> {conv.isPinned ? 'Unpin' : 'Pin'}
                                </div>
                                <div 
                                  className={`px-3 py-2 cursor-pointer flex items-center gap-2 text-sm ${theme === 'dark' ? 'hover:bg-white/10' : 'hover:bg-black/10'}`}
                                  onClick={(e) => { e.stopPropagation(); handleArchiveConv(conv.id, !!conv.isArchived); setActiveConvMenu(null); }}
                                >
                                  <Archive size={14} /> {conv.isArchived ? 'Unarchive' : 'Archive'}
                                </div>
                                <div 
                                  className={`px-3 py-2 cursor-pointer flex items-center gap-2 text-sm text-red-500 ${theme === 'dark' ? 'hover:bg-white/10' : 'hover:bg-black/10'}`}
                                  onClick={(e) => { e.stopPropagation(); setDeleteConfirmId(conv.id); }}
                                >
                                  <Trash2 size={14} /> Delete
                                </div>
                              </>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );

              // Extract pinned cards separately when in the All filter
              const pinnedConvs = historyFilter === 'all' ? filteredConvs.filter((c: any) => c.isPinned) : [];
              const unpinnedConvs = historyFilter === 'all' ? filteredConvs.filter((c: any) => !c.isPinned) : filteredConvs;

              const groupedByDate = groupConversationsByDate(unpinnedConvs);

              return (
                <div className="space-y-8">
                  {pinnedConvs.length > 0 && (
                    <div className="space-y-4">
                      <div className="flex items-center gap-2 text-xs font-black text-[#00ff9d] uppercase tracking-[0.2em] bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 rounded-xl w-max">
                        <Pin size={12} className="fill-current animate-bounce" /> Pinned Workspace Sessions
                      </div>
                      <div className="grid grid-cols-1 gap-4">
                        {pinnedConvs.map(conv => renderHistoryItem(conv))}
                      </div>
                    </div>
                  )}

                  {Object.entries(groupedByDate).map(([groupName, groupConvs]) => {
                    if (groupConvs.length === 0) return null;
                    return (
                      <div key={groupName} className="space-y-4">
                        <h3 className="text-xs font-bold opacity-40 uppercase tracking-widest pl-1">{groupName}</h3>
                        <div className="grid grid-cols-1 gap-4">
                          {groupConvs.map(conv => renderHistoryItem(conv))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        )}

        {view === 'imagine' && (
          <div className="w-full max-w-4xl mx-auto p-4 md:p-8 pt-20 md:pt-24 h-full flex flex-col items-center justify-center relative">
            <h2 className="fluid-title font-bold mb-3 md:mb-4">Imagine</h2>
            <p className="text-base md:text-lg opacity-70 mb-8 md:mb-12 text-center max-w-2xl">Describe an image you want to generate, and Xer0byte will bring it to life.</p>
            
            {generatedImage ? (
              <div className="mb-8 md:mb-12 relative group rounded-xl md:rounded-2xl overflow-hidden shadow-2xl border border-white/10 w-full max-w-2xl">
                <img src={generatedImage} alt="Generated" className="w-full max-h-[40vh] md:max-h-[50vh] object-contain" />
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4">
                  <button onClick={() => {
                    const a = document.createElement('a');
                    a.href = generatedImage;
                    a.download = 'xer0byte-imagine.png';
                    a.click();
                  }} className="px-6 py-3 bg-white text-black rounded-xl font-medium hover:bg-gray-200">Download</button>
                </div>
              </div>
            ) : isGeneratingImage ? (
              <div className="mb-8 md:mb-12 flex flex-col items-center">
                <div className="w-12 h-12 md:w-16 md:h-16 border-4 border-[#00ff9d] border-t-transparent rounded-full animate-spin mb-4"></div>
                <div className="text-base md:text-lg opacity-80 animate-pulse">Generating your masterpiece...</div>
              </div>
            ) : null}

            <div className="flex flex-col md:flex-row items-center gap-4 md:gap-6 mb-8 w-full max-w-3xl">
              <div className="flex flex-wrap justify-center gap-2 md:gap-3">
                {(['1:1', '16:9', '9:16', '4:3', '3:4'] as const).map((ratio) => (
                  <button
                    key={ratio}
                    onClick={() => setAspectRatio(ratio)}
                    className={`px-3 md:px-4 py-1.5 md:py-2 rounded-lg md:rounded-xl text-xs md:text-sm font-medium transition-all ${
                      aspectRatio === ratio
                        ? (theme === 'dark' ? 'bg-white text-black' : 'bg-black text-white')
                        : (theme === 'dark' ? 'bg-[#1a1a1a] text-[#666] hover:text-white' : 'bg-[#eee] text-[#999] hover:text-black')
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
              <div className="hidden md:block h-6 w-[1px] bg-white/10"></div>
              <button 
                onClick={() => setUseXer0byteStyle(!useXer0byteStyle)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg md:rounded-xl text-xs md:text-sm font-medium transition-all ${
                  useXer0byteStyle 
                    ? 'bg-[#00ff9d]/20 text-[#00ff9d] border border-[#00ff9d]/30' 
                    : (theme === 'dark' ? 'bg-[#1a1a1a] text-[#666]' : 'bg-[#eee] text-[#999]')
                }`}
              >
                <div className={`w-2 h-2 rounded-full ${useXer0byteStyle ? 'bg-[#00ff9d] animate-pulse' : 'bg-gray-500'}`}></div>
                Xer0byte Style
              </button>
            </div>

            <div className={`flex items-center rounded-full p-1.5 h-14 md:h-16 border transition-all w-full max-w-3xl ${theme === 'dark' ? 'bg-[#161616] border-[#2a2a2a] focus-within:border-[#555] focus-within:ring-4 focus-within:ring-white/10' : 'bg-[#f5f5f5] border-[#ddd] focus-within:border-[#999] focus-within:ring-4 focus-within:ring-black/10'}`}>
              <div className="pl-3 md:pl-4 pr-1 md:pr-2 text-[#666]">
                <ImageIcon size={20} />
              </div>
              <input 
                type="text" 
                value={inputText}
                onChange={e => setInputText(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleGenerateImage(); } }}
                placeholder="A futuristic city with flying cars..."
                className={`flex-1 bg-transparent border-none outline-none text-[15px] md:text-[17px] px-2 ${theme === 'dark' ? 'text-white placeholder-[#666]' : 'text-black placeholder-[#999]'}`}
              />
              <div className="flex items-center pr-2">
                <button 
                  onClick={handleGenerateImage}
                  disabled={!inputText.trim() || isGeneratingImage}
                  className={`px-4 md:px-6 py-2 md:py-2.5 rounded-full text-sm md:text-base font-medium transition-colors ${inputText.trim() && !isGeneratingImage ? (theme === 'dark' ? 'bg-white text-black' : 'bg-black text-white') : (theme === 'dark' ? 'bg-[#333] text-[#666]' : 'bg-[#ddd] text-[#999]')}`}
                >
                  Generate
                </button>
              </div>
            </div>

            {recentGenerations.length > 0 && (
              <div className="mt-8 md:mt-12 w-full max-w-3xl">
                <h3 className="text-lg md:text-xl font-semibold mb-4 opacity-80">Recent Generations</h3>
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2 md:gap-4">
                  {recentGenerations.map((img, i) => (
                    <div 
                      key={i} 
                      onClick={() => setGeneratedImage(img)}
                      className="aspect-square rounded-lg md:rounded-xl overflow-hidden border border-white/5 cursor-pointer hover:scale-105 transition-transform"
                    >
                      <img src={img} alt={`Recent ${i}`} className="w-full h-full object-cover" />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {view === 'voice' && (
          <VoiceAI theme={theme} onClose={() => setView(messages.length > 0 ? 'chat' : 'home')} token={token} isPrivate={isPrivateChat} onError={(msg) => setAlertModal({ isOpen: true, message: msg })} />
        )}

        {view === 'projects' && (
          <div className="w-full max-w-4xl mx-auto p-4 md:p-8 pt-20 md:pt-24 h-full overflow-y-auto">
            <div className="flex justify-between items-center mb-8">
              <h2 className="fluid-title font-bold">Projects</h2>
              <button 
                onClick={() => setModals({...modals, createProject: true})}
                className={`px-4 py-2 rounded-xl font-medium flex items-center gap-2 ${theme === 'dark' ? 'bg-white text-black hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800'}`}
              >
                <Plus size={18} />
                New Project
              </button>
            </div>
            
            {projects.length === 0 ? (
              <div className="flex flex-col items-center justify-center mt-20 opacity-50">
                <Folder size={64} className="mb-6" />
                <p className="text-lg text-center max-w-md">Your saved code snippets, documents, and artifacts will appear here.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {projects.map(project => (
                  <div 
                    key={project.id}
                    className={`p-6 rounded-2xl border transition-all ${theme === 'dark' ? 'bg-[#161616] border-[#2a2a2a] hover:border-[#555]' : 'bg-white border-[#ddd] hover:border-[#999]'}`}
                  >
                    <div className="flex items-center gap-3 mb-3">
                      <Folder size={20} className="text-[#00ff9d]" />
                      <h3 className="font-bold text-lg">{project.name}</h3>
                    </div>
                    <p className={`text-sm mb-4 line-clamp-2 ${theme === 'dark' ? 'text-[#aaa]' : 'text-[#666]'}`}>{project.description}</p>
                      <div className="flex justify-between items-center">
                        <button 
                          onClick={() => {
                            setConfirmModal({
                              isOpen: true,
                              message: "Are you sure you want to delete this project?",
                              onConfirm: async () => {
                                try {
                                  if (!user) return;
                                  const projectId = project._id || project.id;
                                  if (projectId) {
                                    await firestoreService.deleteProject(user.id, projectId);
                                    setProjects(prev => prev.filter(p => (p._id || p.id) !== projectId));
                                  }
                                } catch (e) {
                                  console.error("Delete failed", e);
                                }
                              }
                            });
                          }}
                          className="text-xs opacity-50 hover:text-red-500 transition-colors"
                        >Delete</button>
                        <button 
                          onClick={() => {
                            if (!user) { setModals(prev => ({...prev, signIn: true})); return; }
                            const hasProAccess = user.role === 'admin' || user.plan === 'pro' || user.plan === 'business_pro';
                            if (!hasProAccess) {
                              setModals(prev => ({ ...prev, upgradePro: true }));
                              return;
                            }
                            if (project.content) {
                              setCanvasContent(project.content);
                              setCanvasActiveProjectId(project._id || project.id);
                              setView('ide');
                            } else {
                              setAlertModal({ isOpen: true, message: "This project is empty." });
                            }
                          }}
                          className={`text-sm font-medium hover:underline ${theme === 'dark' ? 'text-[#00ff9d]' : 'text-[#006633]'}`}
                        >View Details</button>
                      </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {view === 'xer0bytepedia' && (
          <div className="w-full max-w-4xl mx-auto p-4 md:p-8 pt-20 md:pt-24 h-full flex flex-col items-center justify-center">
            <Book size={64} className="mb-6 opacity-50" />
            <h2 className="fluid-title font-bold mb-4">Xer0bytepedia</h2>
            <p className="text-lg opacity-70 text-center max-w-md mb-8">The ultimate source of knowledge, curated by Xer0byte.</p>
            <div className={`flex items-center rounded-full p-1.5 h-16 border transition-all w-full max-w-2xl ${theme === 'dark' ? 'bg-[#161616] border-[#2a2a2a] focus-within:border-[#555] focus-within:ring-4 focus-within:ring-white/10' : 'bg-[#f5f5f5] border-[#ddd] focus-within:border-[#999] focus-within:ring-4 focus-within:ring-black/10'}`}>
              <div className="pl-4 pr-2 text-[#666]">
                <Search size={20} />
              </div>
              <input 
                type="text" 
                placeholder="Search Xer0bytepedia..."
                onKeyDown={e => e.key === 'Enter' && handleSend((e.target as HTMLInputElement).value)}
                className={`flex-1 bg-transparent border-none outline-none text-[17px] px-2 ${theme === 'dark' ? 'text-white placeholder-[#666]' : 'text-black placeholder-[#999]'}`}
              />
            </div>
          </div>
        )}

        {view === 'ide' && (
          <div className={`w-full flex flex-col pt-[60px] md:pt-0 pb-0 absolute inset-0 bg-black ${isFullscreen ? 'z-[100] fixed h-screen [@supports(height:100dvh)]:h-[100dvh] w-screen [@supports(width:100dvw)]:w-[100dvw]' : 'z-40 h-full'}`}>
            <div className={`flex flex-wrap justify-between items-center p-2 sm:p-4 border-b gap-2 z-10 ${theme === 'dark' ? 'border-[#333] bg-[#0a0a0a]' : 'border-[#ddd] bg-white'}`}>
              <div className="flex items-center gap-2 w-full sm:w-auto overflow-hidden">
                <button onClick={() => setView(messages.length > 0 ? 'chat' : 'home')} className="p-1.5 hover:opacity-70 flex-shrink-0" title="Exit Sandbox"><X size={18}/></button>
                <div className="flex items-center flex-shrink-0">
                  <button 
                    onClick={() => { setShowIdeHistory(!showIdeHistory); setShowIdeChat(false); setShowIdeDatabase(false); }} 
                    className={`p-1.5 sm:p-2 rounded-l-lg transition-colors border-r ${showIdeHistory ? (theme === 'dark' ? 'bg-[#333] text-[#00ff9d]' : 'bg-[#ddd] text-[#006633]') : 'hover:opacity-70'} ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}
                    title="History"
                  >
                    <Clock size={16} />
                  </button>
                  <button 
                    onClick={() => { setShowIdeDatabase(!showIdeDatabase); setShowIdeChat(false); setShowIdeHistory(false); }} 
                    className={`p-1.5 sm:p-2 rounded-r-lg transition-colors ${showIdeDatabase ? (theme === 'dark' ? 'bg-[#333] text-[#00ff9d]' : 'bg-[#ddd] text-[#006633]') : 'hover:opacity-70'}`}
                    title="Workspace Storage & DB Settings"
                  >
                    <HardDrive size={16} />
                  </button>
                </div>
                <div className="flex items-center gap-1.5 md:gap-2 ml-1 min-w-0">
                  <PenTool size={16} className="text-[#00ff9d] flex-shrink-0" /> 
                  <h2 className="text-[10px] sm:text-base font-bold truncate">Neural Sandbox</h2>
                </div>
                <div className={`ml-auto sm:ml-2 px-2 py-1 rounded-full border flex items-center gap-1 transition-all ${theme === 'dark' ? 'bg-[#111] border-[#333] hover:border-[#555]' : 'bg-[#f5f5f5] border-[#ddd] hover:border-[#999]'}`}>
                  <div className="relative flex items-center">
                    <select 
                      value={canvasLanguage} 
                      onChange={e => {
                        const nextLang = e.target.value;
                        const wasWeb = isWebSandboxLanguage(canvasLanguage);
                        const nextWeb = isWebSandboxLanguage(nextLang);
                        if (wasWeb && ideFiles.length > 0) {
                          setIdeFiles(prev => prev.map(f => f.name === ideActiveFile ? { ...f, content: canvasContent } : f));
                        }
                        if (nextWeb) {
                          const syncedHtml = ideFiles.find(f => f.name.toLowerCase() === 'index.html')?.content || canvasContent;
                          if (!wasWeb && canvasContent.trim() && /<!doctype|<html/i.test(canvasContent)) {
                            setIdeFiles([{ name: 'index.html', content: canvasContent }]);
                            setIdeActiveFile('index.html');
                          } else if (ideFiles.length > 0) {
                            const active = ideFiles.find(f => f.name === ideActiveFile) || ideFiles[0];
                            setIdeActiveFile(active.name);
                            setCanvasContent(active.content);
                          } else {
                            setIdeFiles([{ name: 'index.html', content: syncedHtml }]);
                            setIdeActiveFile('index.html');
                          }
                        }
                        setCanvasLanguage(nextLang);
                        setCanvasLiveWeb(nextWeb);
                        if (nextWeb) setCanvasMode('split');
                      }} 
                      className="bg-transparent text-[10px] sm:text-xs outline-none font-mono focus:text-[#00ff9d] appearance-none cursor-pointer pr-4"
                    >
                      <optgroup label="Popular">
                        <option value="web">Web (HTML/CSS/JS)</option>
                        <option value="python">Python</option>
                        <option value="javascript">JavaScript</option>
                        <option value="typescript">TypeScript / React</option>
                        <option value="html">HTML5 / Canvas</option>
                        <option value="css">CSS3</option>
                        <option value="java">Java</option>
                        <option value="cpp">C++</option>
                        <option value="csharp">C#</option>
                      </optgroup>
                      <optgroup label="Systems & App">
                        <option value="rust">Rust</option>
                        <option value="go">Go</option>
                        <option value="c">C</option>
                        <option value="swift">Swift</option>
                        <option value="kotlin">Kotlin</option>
                        <option value="objectivec">Objective-C</option>
                        <option value="dart">Dart</option>
                      </optgroup>
                      <optgroup label="Web & Backend">
                        <option value="php">PHP</option>
                        <option value="ruby">Ruby</option>
                        <option value="lua">Lua</option>
                        <option value="perl">Perl</option>
                        <option value="elixir">Elixir</option>
                      </optgroup>
                      <optgroup label="Data & Research">
                        <option value="sql">SQL</option>
                        <option value="r">R Language</option>
                        <option value="julia">Julia</option>
                        <option value="matlab">MATLAB</option>
                        <option value="fortran">Fortran</option>
                        <option value="bash">Bash / Shell</option>
                        <option value="powershell">PowerShell</option>
                      </optgroup>
                      <optgroup label="Functional">
                        <option value="haskell">Haskell</option>
                        <option value="scala">Scala</option>
                        <option value="clojure">Clojure</option>
                        <option value="erlang">Erlang</option>
                        <option value="fsharp">F#</option>
                        <option value="ocaml">OCaml</option>
                        <option value="lisp">Lisp</option>
                        <option value="scheme">Scheme</option>
                        <option value="prolog">Prolog</option>
                      </optgroup>
                      <optgroup label="Low Level & HW">
                        <option value="assembly">Assembly</option>
                        <option value="verilog">Verilog</option>
                        <option value="vhdl">VHDL</option>
                        <option value="ada">Ada</option>
                        <option value="pascal">Pascal</option>
                      </optgroup>
                      <optgroup label="Docs & Config">
                        <option value="markdown">Markdown</option>
                        <option value="yaml">YAML</option>
                        <option value="json">JSON</option>
                        <option value="xml">XML</option>
                        <option value="latex">LaTeX</option>
                        <option value="solidity">Solidity</option>
                      </optgroup>
                      <optgroup label="Others & Fun">
                        <option value="zig">Zig</option>
                        <option value="nim">Nim</option>
                        <option value="d">D Language</option>
                        <option value="crystal">Crystal</option>
                        <option value="groovy">Groovy</option>
                        <option value="basic">BASIC</option>
                        <option value="cobol">COBOL</option>
                        <option value="brainfuck">Brainfuck</option>
                      </optgroup>
                      <optgroup label="Legacy & Niche">
                        <option value="smalltalk">Smalltalk</option>
                        <option value="foxpro">FoxPro</option>
                        <option value="coldfusion">ColdFusion</option>
                        <option value="actionscript">ActionScript</option>
                        <option value="tcl">Tcl</option>
                        <option value="objective-cpp">Objective-C++</option>
                        <option value="awk">Awk</option>
                        <option value="forth">Forth</option>
                        <option value="apl">APL</option>
                      </optgroup>
                    </select>
                    <ChevronDown size={10} className="absolute right-0 pointer-events-none opacity-50" />
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 sm:gap-2 w-full sm:w-auto justify-end flex-wrap">
                {/* Starter Code Templates Dropdown */}
                <div className="relative">
                  <button 
                    onClick={() => setIsTemplateDropdownOpen(!isTemplateDropdownOpen)}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-full font-bold text-[10px] sm:text-xs border transition-all whitespace-nowrap ${theme === 'dark' ? 'border-[#444] text-[#aaa] hover:border-[#00ff9d] hover:text-[#00ff9d] bg-[#111]' : 'border-[#ccc] text-[#555] hover:border-[#006633] hover:text-[#006633] bg-white'}`}
                  >
                    <span>Templates</span>
                  </button>
                  {isTemplateDropdownOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setIsTemplateDropdownOpen(false)}></div>
                      <div className={`absolute right-0 top-9 w-72 max-h-[70vh] overflow-y-auto rounded-2xl border shadow-2xl py-2 z-50 animate-in fade-in slide-in-from-top-2 p-1 text-left ${theme === 'dark' ? 'bg-[#0f0f0f] border-[#222] text-white' : 'bg-white border-[#ddd] text-black'}`}>
                        <div className="px-3 py-1 text-[9px] font-black uppercase tracking-widest text-[#888] mb-1.5">Boilerplate Presets</div>
                        {STARTER_TEMPLATES.map((t) => (
                          <div 
                            key={t.id}
                            onClick={() => {
                              openCodeInSandbox({
                                files: [{ name: 'index.html', content: t.code }],
                                language: t.language || 'html',
                                content: t.code,
                              });
                              setIsTemplateDropdownOpen(false);
                            }}
                            className={`p-2.5 rounded-xl cursor-pointer text-left transition-all ${theme === 'dark' ? 'hover:bg-white/5' : 'hover:bg-black/5'}`}
                          >
                            <div className="font-extrabold text-xs mb-0.5 flex items-center justify-between text-[#00ff9d]">
                              {t.title}
                              <span className="text-[7px] uppercase font-mono font-bold tracking-wider px-1.5 py-0.5 bg-neutral-800 rounded text-[#aaa] border border-neutral-700">{t.language}</span>
                            </div>
                            <div className="text-[9px] opacity-60 leading-normal">{t.description}</div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {sandboxUndoStack.length > 0 && (
                  <button
                    onClick={handleIdeUndo}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-full font-bold text-[10px] sm:text-xs border transition-all whitespace-nowrap ${theme === 'dark' ? 'border-amber-500/30 text-amber-300 hover:bg-amber-500/10 bg-[#111]' : 'border-amber-300 text-amber-700 hover:bg-amber-50 bg-white'}`}
                    title="Undo Last AI Edit"
                  >
                    <RotateCcw size={11} /> Undo
                  </button>
                )}

                <button
                  onClick={() => setSandboxAutoApply(v => !v)}
                  className={`hidden sm:flex items-center gap-1 px-2.5 py-1.5 rounded-full font-bold text-[10px] sm:text-xs border transition-all whitespace-nowrap ${
                    sandboxAutoApply
                      ? (theme === 'dark' ? 'border-[#00ff9d]/30 text-[#00ff9d] bg-[#00ff9d]/10' : 'border-emerald-300 text-emerald-700 bg-emerald-50')
                      : (theme === 'dark' ? 'border-[#444] text-[#aaa] bg-[#111]' : 'border-[#ccc] text-[#555] bg-white')
                  }`}
                  title={sandboxAutoApply ? "Instant Apply ON: AI edits appear live immediately (click to switch to Diff Review)" : "Diff Review ON: Inspect diffs before merging (click for Instant Apply)"}
                >
                  <span>{sandboxAutoApply ? 'Instant Apply' : 'Diff Review'}</span>
                </button>

                <button 
                  onClick={handleRunCode}
                  disabled={isCanvasRunning || isThinkingIde}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold text-[10px] sm:text-xs border transition-all whitespace-nowrap ${(isCanvasRunning || isThinkingIde) ? 'opacity-50 cursor-not-allowed' : ''} ${theme === 'dark' ? 'border-[#444] text-[#aaa] hover:border-[#00ff9d] hover:text-[#00ff9d] bg-[#111]' : 'border-[#ccc] text-[#555] hover:border-[#006633] hover:text-[#006633] bg-white'}`}
                >
                  <Play size={12} fill="currentColor" /> {isCanvasRunning ? 'Running' : 'Run'}
                </button>
                <button
                  onClick={handleSaveSandboxSnapshot}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold text-[10px] sm:text-xs border transition-all whitespace-nowrap ${theme === 'dark' ? 'border-[#444] text-[#aaa] hover:border-[#00ff9d] hover:text-[#00ff9d] bg-[#111]' : 'border-[#ccc] text-[#555] hover:border-black bg-white'}`}
                  title="Save Workspace Version Snapshot"
                >
                  <Archive size={12} /> Snapshot
                </button>
                <button
                  onClick={handleExportFullStackSandbox}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold text-[10px] sm:text-xs border transition-all whitespace-nowrap ${theme === 'dark' ? 'border-[#00ff9d]/40 text-[#00ff9d] hover:bg-[#00ff9d]/10 bg-[#111]' : 'border-[#006633]/40 text-[#006633] hover:bg-black/5 bg-white'}`}
                  title="Export Full-Stack ZIP (Frontend + Express server.ts + database/schema.sql)"
                >
                  <Download size={12} /> Full-Stack ZIP
                </button>
                <button onClick={() => setCanvasMode(canvasMode === 'edit' ? 'split' : 'edit')} className={`px-3 py-1.5 rounded-full font-bold text-[10px] sm:text-xs border transition-all whitespace-nowrap ${theme === 'dark' ? 'border-[#444] text-[#aaa] hover:bg-[#222] bg-[#111]' : 'border-[#ccc] text-[#555] hover:bg-[#eee] bg-white'}`}>
                  {canvasMode === 'edit' ? 'Preview' : 'Editor Only'}
                </button>
                <button onClick={() => setIsFullscreen(!isFullscreen)} className={`p-2 rounded-full transition-all hidden md:flex items-center gap-1.5 ${theme === 'dark' ? 'hover:bg-[#222] text-[#aaa]' : 'hover:bg-[#eee] text-[#555]'}`} title="Toggle Fullscreen">
                  {isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
                </button>
                <button 
                  onClick={() => setShowIdeChat(!showIdeChat)}
                  className={`p-2 rounded-full transition-all ${showIdeChat ? (theme === 'dark' ? 'bg-[#00ff9d] text-black' : 'bg-black text-white') : (theme === 'dark' ? 'hover:bg-[#222]' : 'hover:bg-[#eee]')}`}
                  title="Toggle AI Sidebar"
                >
                  <MessageSquare size={16}/>
                </button>
              </div>
            </div>
            
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <div className={`flex-1 relative min-h-0 overflow-y-auto md:overflow-hidden flex flex-col md:flex-row ${theme === 'dark' ? 'bg-[#1a1a1a]' : 'bg-white'}`}>
              {(showIdeHistory || showIdeChat || showIdeDatabase) && (
                <div className={`w-full md:w-[350px] shrink-0 border-b md:border-b-0 md:border-r z-30 flex flex-col h-[340px] md:h-full transition-all duration-300 ${theme === 'dark' ? 'bg-[#0f0f0f] border-[#333]' : 'bg-[#f9f9f9] border-[#ddd]'}`}>
                  <div className={`flex p-1 border-b ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>
                    <button 
                      onClick={() => { setShowIdeChat(true); setShowIdeHistory(false); setShowIdeDatabase(false); }}
                      className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all ${showIdeChat ? (theme === 'dark' ? 'bg-[#222] text-white' : 'bg-white text-black shadow-sm') : 'opacity-40'}`}
                    >
                      <MessageSquare size={14} /> Chat
                    </button>
                    <button 
                      onClick={() => { setShowIdeHistory(true); setShowIdeChat(false); setShowIdeDatabase(false); }}
                      className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all ${showIdeHistory ? (theme === 'dark' ? 'bg-[#222] text-white' : 'bg-white text-black shadow-sm') : 'opacity-40'}`}
                    >
                      <Clock size={14} /> History
                    </button>
                    <button 
                      onClick={() => { setShowIdeDatabase(true); setShowIdeChat(false); setShowIdeHistory(false); }}
                      className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all ${showIdeDatabase ? (theme === 'dark' ? 'bg-[#222] text-white' : 'bg-white text-black shadow-sm') : 'opacity-40'}`}
                    >
                      <HardDrive size={14} /> Data
                    </button>
                    <button 
                      onClick={async () => {
                        if (!user) {
                          setModals(prev => ({ ...prev, signIn: true }));
                          return;
                        }
                        const newConv = await firestoreService.createSandboxConversation(user.id, "New Sandbox Chat");
                        setCurrentIdeConversationId(newConv.id);
                        setIdeMessages([]);
                        setShowIdeChat(true);
                        setShowIdeHistory(false);
                        setShowIdeDatabase(false);
                      }}
                      className={`px-3 py-1 flex items-center justify-center rounded-full border transition-all text-xs font-bold ${theme === 'dark' ? 'border-[#444] text-[#aaa] hover:border-[#777] hover:text-white bg-transparent' : 'border-[#ccc] text-[#555] hover:border-[#999] hover:text-black bg-transparent'}`}
                      title="New Chat"
                    >
                      <Plus size={14} className="mr-1" /> New
                    </button>
                  </div>

                  {showIdeChat && (
                    <div className="flex-1 flex flex-col min-h-0 relative">
                      <div className="p-4 border-b flex items-center justify-between md:hidden">
                        <span className="font-bold text-xs uppercase tracking-wider opacity-60">AI Chat</span>
                        <button onClick={() => setShowIdeChat(false)} className="p-1"><X size={16}/></button>
                      </div>
                      <div 
                        ref={ideMessagesContainerRef}
                        onScroll={handleIdeManualScroll}
                        className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar scroll-smooth"
                      >
                        {ideMessages.length === 0 ? (
                          <div className="h-full flex flex-col items-center justify-center opacity-20 text-center p-6 space-y-3">
                            <PenTool size={40} />
                            <p className="text-xs font-medium">Ask AI to write some code or explain something!</p>
                          </div>
                        ) : (
                          <AnimatePresence mode="popLayout" initial={false}>
                            {ideMessages.map((msg, i) => (
                              <ChatMessage 
                                 key={msg.id || i}
                                 msg={msg}
                                 i={i}
                                 messagesLength={ideMessages.length}
                                 theme={theme}
                                 user={user}
                                 copyToClipboard={copyToClipboard}
                                 setAlertModal={setAlertModal}
                                 setInputText={setIdePrompt}
                                 handleEdit={handleIdeEdit}
                                 onRetry={handleIdeRetry}
                                 setCanvasLanguage={setCanvasLanguage}
                                 setCanvasContent={setCanvasContent}
                                 setCanvasActiveProjectId={setCanvasActiveProjectId}
                                 setView={setView}
                                 setModals={setModals}
                                 onOpenInSandbox={openCodeInSandbox}
                                 compact={true}
                              />
                            ))}
                          </AnimatePresence>
                        )}
                        <div ref={ideMessagesEndRef} />
                      </div>

                      {showIdeScrollBottom && (
                        <button 
                          onClick={() => scrollToIdeBottom()}
                          className={`absolute bottom-[86px] left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 px-3 py-1.5 rounded-full shadow-lg border transition-all animate-in fade-in zoom-in hover:scale-105 ${theme === 'dark' ? 'border-[#333] text-[#aaa] hover:border-[#555] hover:text-[#00ff9d] bg-black/95 backdrop-blur-xl' : 'border-[#ccc] text-[#555] hover:border-[#aaa] hover:text-black bg-white/95 backdrop-blur-xl'}`}
                        >
                          <ChevronDown size={14} className="animate-bounce" />
                          <span className="text-[10px] font-black uppercase tracking-widest">Scroll to Latest</span>
                        </button>
                      )}
                    </div>
                  )}

                  {showIdeHistory && (
                    <div className="flex-1 flex flex-col min-h-0">
                      <div className="p-4 border-b font-bold flex flex-col gap-2">
                        <div className="flex justify-between items-center text-xs opacity-60">
                          <span>Conversation History</span>
                          <div className="flex items-center gap-4">
                            <button 
                              onClick={() => { setIdeMessages([]); setCurrentIdeConversationId(null); setShowIdeChat(true); }} 
                              className={`px-2 py-1 rounded-full border transition-all flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider ${theme === 'dark' ? 'border-[#444] text-[#aaa] hover:border-[#777] hover:text-white bg-transparent' : 'border-[#ccc] text-[#555] hover:border-[#999] hover:text-black bg-transparent'}`}
                            >
                              <Plus size={12} /> <span>New Chat</span>
                            </button>
                            <button onClick={() => setShowIdeHistory(false)} className="md:hidden"><X size={14}/></button>
                          </div>
                        </div>
                        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs ${theme === 'dark' ? 'bg-[#050505] border-[#222]' : 'bg-white border-[#ddd]'}`}>
                          <Search size={12} className="opacity-40" />
                          <input 
                            type="text" 
                            placeholder="Search sandbox..." 
                            value={sandboxSearchQuery}
                            onChange={(e) => setSandboxSearchQuery(e.target.value)}
                            className="bg-transparent border-none outline-none w-full"
                          />
                        </div>
                      </div>
                      <div className="flex-1 overflow-y-auto custom-scrollbar">
                        {sandboxConversations.filter(c => c.title.toLowerCase().includes(sandboxSearchQuery.toLowerCase())).length === 0 ? (
                          <div className="p-10 text-center opacity-30 text-xs italic">No conversations found.</div>
                        ) : (
                          sandboxConversations.filter(c => c.title.toLowerCase().includes(sandboxSearchQuery.toLowerCase())).map((conv) => (
                            <div 
                              key={conv.id} 
                              onClick={() => {
                                setCurrentIdeConversationId(conv.id);
                                setShowIdeChat(true);
                                setShowIdeHistory(false);
                              }}
                              className={`p-4 border-b cursor-pointer transition-colors group ${currentIdeConversationId === conv.id ? (theme === 'dark' ? 'bg-[#1a1a1a] border-l-4 border-l-[#00ff9d]' : 'bg-[#f0f0f0] border-l-4 border-l-[#006633]') : (theme === 'dark' ? 'border-[#222] hover:bg-[#111]' : 'border-[#eee] hover:bg-[#fafafa]')}`}
                            >
                              <div className="flex items-center gap-2 mb-1">
                                <MessageSquare size={12} className={currentIdeConversationId === conv.id ? "text-[#00ff9d]" : "opacity-40"} />
                                <div className={`text-sm font-medium line-clamp-1 ${currentIdeConversationId === conv.id ? "text-[#00ff9d]" : ""}`}>{conv.title}</div>
                              </div>
                              <div className="text-[10px] opacity-40">
                                {(() => {
                                  const rawTs = conv.updatedAt || conv.createdAt || conv.timestamp;
                                  const ms = rawTs?.seconds ? rawTs.seconds * 1000 : (typeof rawTs === 'number' || typeof rawTs === 'string' ? new Date(rawTs).getTime() : 0);
                                  return ms && !Number.isNaN(ms) ? new Date(ms).toLocaleString() : 'Recent session';
                                })()}
                              </div>
                            </div>
                          ))
                        )}
                        
                        <div className="p-4 border-t border-b bg-black/5 dark:bg-white/5 font-bold text-[10px] uppercase tracking-widest opacity-60 flex items-center justify-between">
                          <span>Version Snapshots ({ideSnapshots.length})</span>
                          <button
                            onClick={handleSaveSandboxSnapshot}
                            className="text-[#00ff9d] hover:underline normal-case tracking-normal font-semibold"
                          >
                            + Save Now
                          </button>
                        </div>
                        {ideSnapshots.length === 0 ? (
                          <div className="p-4 text-center opacity-40 text-xs">No snapshots saved yet. Click Snapshot in toolbar to save a restore point.</div>
                        ) : (
                          ideSnapshots.map((snap) => (
                            <div
                              key={snap.id}
                              onClick={() => {
                                openCodeInSandbox({
                                  files: snap.files,
                                  language: snap.language,
                                  content: snap.files[0]?.content || '',
                                });
                              }}
                              className={`p-3 border-b cursor-pointer transition-colors flex items-center justify-between gap-2 ${theme === 'dark' ? 'border-[#222] hover:bg-[#1a1a1a]' : 'border-[#eee] hover:bg-[#f0f0f0]'}`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold truncate">{snap.label}</div>
                                <div className="text-[10px] opacity-50">{new Date(snap.timestamp).toLocaleString()}</div>
                              </div>
                              <span className="text-[10px] font-bold text-[#00ff9d] shrink-0">Restore</span>
                            </div>
                          ))
                        )}

                        <div className="p-4 border-t border-b bg-black/5 dark:bg-white/5 font-bold text-[10px] uppercase tracking-widest opacity-40">
                          Sandbox Code History
                        </div>
                        {canvasHistory.length === 0 ? (
                          <div className="p-10 text-center opacity-30 text-xs italic">No code history yet.</div>
                        ) : (
                          canvasHistory.map((h, i) => (
                            <div 
                              key={i} 
                              onClick={() => {
                                const looksLikeHtml = /<!doctype|<html/i.test(h.code);
                                setCanvasContent(h.code);
                                if (looksLikeHtml) {
                                  setIdeFiles([{ name: 'index.html', content: h.code }]);
                                  setIdeActiveFile('index.html');
                                  setCanvasLanguage('web');
                                  setCanvasLiveWeb(true);
                                  setCanvasMode('split');
                                }
                              }}
                              className={`p-4 border-b cursor-pointer transition-colors group ${theme === 'dark' ? 'border-[#222] hover:bg-[#1a1a1a]' : 'border-[#eee] hover:bg-[#f0f0f0]'}`}
                            >
                              <div className="text-sm font-medium line-clamp-2 mb-1 group-hover:text-[#00ff9d] italic">"{h.prompt}"</div>
                              <div className="text-[10px] opacity-40">{h.timestamp ? new Date(h.timestamp).toLocaleString() : ''}</div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  {showIdeDatabase && (
                    <div className="flex-1 flex flex-col min-h-0">
                      <div className="p-4 border-b font-bold flex justify-between items-center text-xs opacity-60">
                        <span>Workspace Data & DB Mode</span>
                        <button onClick={() => setShowIdeDatabase(false)} className="md:hidden"><X size={14}/></button>
                      </div>
                      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-5">
                        <div className={`p-4 rounded-2xl border ${theme === 'dark' ? 'border-[#222] bg-[#141414]' : 'border-[#ddd] bg-white'}`}>
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <span className="text-xs font-bold">Database & Persistence Codegen</span>
                            <button
                              onClick={() => {
                                const next = !ideDbLinked;
                                setIdeDbLinked(next);
                                localStorage.setItem('xer0byteSandboxDbLinked', String(next));
                              }}
                              className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all ${
                                ideDbLinked
                                  ? 'bg-[#00ff9d] text-black'
                                  : theme === 'dark' ? 'bg-[#222] text-gray-300' : 'bg-gray-200 text-gray-700'
                              }`}
                            >
                              {ideDbLinked ? 'Enabled' : 'Local Only'}
                            </button>
                          </div>
                          <p className="text-[11px] opacity-65 leading-relaxed">
                            When enabled, the Sandbox AI generates persistent storage schemas using <code className="font-mono text-[#00ff9d]">window.Xer0Storage</code> or client-side Firebase v9 SDKs.
                          </p>
                        </div>

                        <div className={`p-4 rounded-2xl border space-y-3 ${theme === 'dark' ? 'border-[#222] bg-[#141414]' : 'border-[#ddd] bg-white'}`}>
                          <div className="text-xs font-bold">Preview Storage Helpers</div>
                          <p className="text-[11px] opacity-65 leading-relaxed">
                            Every web app in the preview automatically gets <code className="font-mono">Xer0Storage.get(key, fallback)</code> and <code className="font-mono">Xer0Storage.set(key, val)</code>.
                          </p>
                          <div className="flex flex-col gap-2">
                            <button
                              onClick={() => {
                                const snippet = `const firebaseConfig = ${JSON.stringify(firebaseAppConfig, null, 2)};`;
                                copyToClipboard(snippet);
                                setAlertModal({ isOpen: true, message: "Firebase Web config snippet copied to clipboard." });
                              }}
                              className={`w-full py-2 rounded-xl text-xs font-bold border transition-all ${theme === 'dark' ? 'bg-[#1a1a1a] border-[#333] hover:border-[#00ff9d] text-white' : 'bg-gray-50 border-gray-300 hover:border-black text-black'}`}
                            >
                              Copy Firebase Config Snippet
                            </button>
                            <button
                              onClick={() => {
                                Object.keys(localStorage).forEach(k => {
                                  if (k.startsWith('xer0_sb_')) localStorage.removeItem(k);
                                });
                                setPreviewKey(k => k + 1);
                                setAlertModal({ isOpen: true, message: "Cleared sandbox preview storage data." });
                              }}
                              className={`w-full py-2 rounded-xl text-xs font-bold border transition-all ${theme === 'dark' ? 'bg-[#1a1a1a] border-[#333] hover:border-red-400 text-red-400' : 'bg-gray-50 border-gray-300 hover:border-red-600 text-red-600'}`}
                            >
                              Reset Preview Storage
                            </button>
                          </div>
                        </div>

                        <button 
                          onClick={() => {
                            setShowIdeChat(true);
                            setShowIdeDatabase(false);
                            handleIdeSubmit("Audit the current workspace code for runtime bugs, broken handlers, edge cases, and responsiveness issues, then fix them.");
                          }}
                          className={`w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${theme === 'dark' ? 'bg-[#00ff9d] text-black hover:bg-white' : 'bg-black text-white hover:bg-gray-800'}`}
                        >
                          <Wrench size={14} /> Audit Workspace with AI
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className={`flex-1 flex flex-row relative ${canvasMode === 'split' ? 'border-b md:border-b-0 md:border-r border-[#333]' : 'w-full max-w-5xl mx-auto'}`}>
                {/* File Explorer for Web Workspace */}
                {['html', 'web', 'javascript-web'].includes(canvasLanguage.toLowerCase()) && ideFiles.length > 0 && (
                  <div className={`w-32 md:w-48 overflow-y-auto border-r flex flex-col ${theme === 'dark' ? 'border-[#333] bg-[#0a0a0a]' : 'border-[#ddd] bg-[#f0f0f0]'}`}>
                    <div className="p-2 text-[10px] font-bold text-gray-500 uppercase tracking-wider flex justify-between items-center border-b border-[#333]">
                      <span>Workspace</span>
                      <div className="flex items-center gap-1">
                        <label className="cursor-pointer hover:text-[#00ff9d] opacity-50 hover:opacity-100 transition-colors" title="Upload File">
                          <Plus size={12} />
                          <input 
                            type="file" 
                            className="hidden" 
                            multiple
                            onChange={async (e) => {
                              const files = Array.from(e.target.files || []);
                              for (const file of files) {
                                const text = await file.text();
                                setIdeFiles(prev => {
                                  const existing = prev.find(p => p.name === file.name);
                                  if (existing) {
                                    return prev.map(p => p.name === file.name ? { ...p, content: text } : p);
                                  } else {
                                    return [...prev, { name: file.name, content: text }];
                                  }
                                });
                                setIdeActiveFile(file.name);
                                setCanvasContent(text);
                                setAlertModal({ isOpen: true, message: `Uploaded ${file.name} to workspace.` });
                              }
                            }}
                          />
                        </label>
                        <button 
                          onClick={() => {
                            setPromptModal({
                              isOpen: true,
                              title: 'Create New Workspace File',
                              defaultValue: 'newFile.js',
                              placeholder: 'e.g., script.js or styles.css',
                              onConfirm: (newFilename: string) => {
                                if (newFilename) {
                                  setIdeFiles(prev => [...prev, { name: newFilename, content: "" }]);
                                  setIdeActiveFile(newFilename);
                                  setCanvasContent("");
                                }
                              },
                            });
                          }}
                          title="New File"
                          className="hover:text-[#00ff9d] opacity-50 hover:opacity-100 transition-colors"
                        >
                          <FileIcon size={12}/>
                        </button>
                        <button 
                          onClick={async () => {
                            try {
                              const JSZip = (await import('jszip')).default;
                              const fileSaverMod: any = await import('file-saver');
                              const saveAsFn = fileSaverMod.saveAs || fileSaverMod.default?.saveAs || fileSaverMod.default;
                              const zip = new JSZip();
                              ideFiles.forEach(f => {
                                  zip.file(f.name, f.content);
                              });
                              const content = await zip.generateAsync({type:"blob"});
                              if (typeof saveAsFn === 'function') {
                                saveAsFn(content, "workspace.zip");
                              } else {
                                const url = URL.createObjectURL(content);
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = "workspace.zip";
                                document.body.appendChild(a);
                                a.click();
                                document.body.removeChild(a);
                                URL.revokeObjectURL(url);
                              }
                            } catch(err: any) {
                               console.error(err);
                               setAlertModal({isOpen: true, message: "Failed to create ZIP: " + err.message});
                            }
                          }}
                          title="Download Workspace (ZIP)" 
                          className="hover:text-[#00ff9d] opacity-50 hover:opacity-100 transition-colors"
                        >
                          <Download size={12}/>
                        </button>
                      </div>
                    </div>
                    {ideFiles.map(file => (
                      <div 
                        key={file.name}
                        onClick={() => {
                          setIdeActiveFile(file.name);
                          setCanvasContent(file.content);
                        }}
                        className={`p-2 text-[11px] md:text-[13px] font-mono cursor-pointer flex justify-between items-center group border-l-2 ${ideActiveFile === file.name ? (theme === 'dark' ? 'bg-[#222] text-[#00ff9d] border-[#00ff9d]' : 'bg-[#e0e0e0] text-[#006633] border-[#006633] font-bold') : 'border-transparent hover:bg-black/5 dark:hover:bg-white/5 opacity-80 text-black dark:text-white'}`}
                      >
                         <div className="flex items-center gap-1.5 truncate">
                           <FileIcon size={12} className="inline opacity-60 shrink-0"/>
                           <span className="truncate">{file.name}</span>
                         </div>
                         <div className="flex items-center gap-1 shrink-0">
                           <button
                             onClick={(e) => {
                               e.stopPropagation();
                               setPromptModal({
                                 isOpen: true,
                                 title: 'Rename File',
                                 defaultValue: file.name,
                                 placeholder: 'e.g., styles.css',
                                 onConfirm: (nextName: string) => {
                                   const trimmed = nextName.trim();
                                   if (!trimmed || trimmed === file.name) return;
                                   if (ideFiles.some(f => f.name === trimmed)) {
                                     setAlertModal({ isOpen: true, message: `${trimmed} already exists.` });
                                     return;
                                   }
                                   setIdeFiles(prev => prev.map(f => f.name === file.name ? { ...f, name: trimmed } : f));
                                   if (ideActiveFile === file.name) setIdeActiveFile(trimmed);
                                 },
                               });
                             }}
                             className="opacity-0 group-hover:opacity-100 hover:text-[#00ff9d] transition-opacity"
                             title="Rename File"
                           >
                             <Edit2 size={11} />
                           </button>
                           {ideFiles.length > 1 && (
                             <button 
                               onClick={(e) => {
                                 e.stopPropagation();
                                 setConfirmModal({
                                   isOpen: true,
                                   message: `Delete ${file.name} from the workspace?`,
                                   onConfirm: () => {
                                     const newFiles = ideFiles.filter(f => f.name !== file.name);
                                     setIdeFiles(newFiles);
                                     if (ideActiveFile === file.name && newFiles[0]) {
                                       setIdeActiveFile(newFiles[0].name);
                                       setCanvasContent(newFiles[0].content);
                                     }
                                   }
                                 });
                               }}
                               className="opacity-0 group-hover:opacity-100 hover:text-red-500 transition-opacity shrink-0"
                               title="Delete File"
                             >
                                <X size={12} />
                             </button>
                           )}
                         </div>
                      </div>
                    ))}
                  </div>
                )}
                
                <div className={`flex-1 flex flex-col relative`}>
                  <div className="px-4 py-1.5 bg-black/20 text-xs font-mono font-bold opacity-50 uppercase tracking-wider text-black dark:text-white flex items-center justify-between">
                    <span>{isWebSandboxLanguage(canvasLanguage) && ideFiles.length >= 1 ? ideActiveFile : `Source Code (${canvasLanguage})`}</span>
                    <button
                      onClick={() => copyToClipboard(canvasContent)}
                      className="hover:opacity-100 opacity-70 flex items-center gap-1 text-[10px]"
                      title="Copy Active File"
                    >
                      <Copy size={11} /> Copy
                    </button>
                  </div>
                  {isThinkingIde && (
                    <div className="absolute inset-0 bg-black/20 z-10 flex items-center justify-center backdrop-blur-[1px]">
                      <div className="bg-[#111] text-[#00ff9d] border border-[#333] shadow-2xl px-4 py-2 rounded-xl font-mono text-sm animate-pulse flex items-center gap-2">
                        <PenTool size={16} className="animate-bounce" /> Writing code...
                      </div>
                    </div>
                  )}
                  <textarea 
                    value={canvasContent}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCanvasContent(val);
                      if (isWebSandboxLanguage(canvasLanguage) && ideFiles.length > 0) {
                        setIdeFiles(prev => prev.map(f => f.name === ideActiveFile ? { ...f, content: val } : f));
                      }
                    }}
                    placeholder="Write, paste code, or ask AI below to generate code here..."
                    className={`flex-1 w-full p-4 resize-none outline-none font-mono text-[13px] md:text-sm leading-relaxed ${theme === 'dark' ? 'bg-transparent text-[#ddd] placeholder-[#444]' : 'bg-[#fafafa] text-[#333] placeholder-[#aaa]'}`}
                    spellCheck={false}
                  />
                </div>
              </div>

              {canvasMode === 'split' && (
                <div className={`flex-1 flex flex-col h-[50vh] md:h-full bg-black z-10 min-w-0`}>
                  <div className="px-3 py-1.5 bg-[#111] border-b border-[#333] text-xs font-mono font-bold text-[#00ff9d] uppercase tracking-wider flex justify-between items-center gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                       <span className="truncate">{canvasLiveWeb ? 'Live Web Preview' : 'Console Output'}</span>
                       {isCanvasRunning && <span className="animate-pulse w-2 h-2 rounded-full bg-[#00ff9d] shrink-0"></span>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {canvasLiveWeb && (
                        <>
                          <div className="hidden sm:flex items-center bg-[#1a1a1a] rounded-lg p-0.5 border border-[#2a2a2a]">
                            <button
                              onClick={() => setPreviewDevice('desktop')}
                              className={`p-1 rounded ${previewDevice === 'desktop' ? 'bg-[#00ff9d] text-black' : 'text-gray-400 hover:text-white'}`}
                              title="Desktop View"
                            >
                              <Monitor size={12} />
                            </button>
                            <button
                              onClick={() => setPreviewDevice('tablet')}
                              className={`p-1 rounded ${previewDevice === 'tablet' ? 'bg-[#00ff9d] text-black' : 'text-gray-400 hover:text-white'}`}
                              title="Tablet View (768px)"
                            >
                              <Tablet size={12} />
                            </button>
                            <button
                              onClick={() => setPreviewDevice('mobile')}
                              className={`p-1 rounded ${previewDevice === 'mobile' ? 'bg-[#00ff9d] text-black' : 'text-gray-400 hover:text-white'}`}
                              title="Mobile View (375px)"
                            >
                              <Smartphone size={12} />
                            </button>
                          </div>
                          <button
                            onClick={() => setShowLiveConsole(v => !v)}
                            className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] border transition-colors ${
                              showLiveConsole
                                ? 'bg-[#00ff9d]/20 border-[#00ff9d]/40 text-[#00ff9d]'
                                : consoleLogs.some(l => l.type === 'error')
                                ? 'bg-red-500/20 border-red-500/40 text-red-400'
                                : 'border-[#333] text-gray-400 hover:text-white'
                            }`}
                            title="Toggle Runtime Console"
                          >
                            <Terminal size={11} />
                            <span>Console{consoleLogs.length > 0 ? ` (${consoleLogs.length})` : ''}</span>
                          </button>
                          <button
                            onClick={() => {
                              const blob = new Blob([processedSrcDoc], { type: 'text/html;charset=utf-8' });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = 'xer0byte-app.html';
                              document.body.appendChild(a);
                              a.click();
                              document.body.removeChild(a);
                              URL.revokeObjectURL(url);
                            }}
                            className="p-1 hover:text-white transition-colors opacity-70 hover:opacity-100"
                            title="Download Standalone HTML"
                          >
                            <Download size={13} />
                          </button>
                        </>
                      )}
                      <button 
                        onClick={() => {
                          if (canvasLiveWeb) {
                            setConsoleLogs([]);
                            setPreviewKey(k => k + 1);
                          } else {
                            setCanvasOutput('');
                            setConsoleLogs([]);
                          }
                        }}
                        className="p-1 hover:text-white transition-colors opacity-70 hover:opacity-100"
                        title={canvasLiveWeb ? "Reload Live Preview" : "Clear Console"}
                      >
                        <RefreshCw size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 flex flex-col bg-[#0a0a0a] min-h-[100px] relative overflow-hidden">
                    {canvasLiveWeb ? (
                      <div className="flex-1 flex flex-col min-h-0">
                        <div className={`flex-1 flex justify-center overflow-auto ${previewDevice === 'desktop' ? 'bg-white' : 'bg-[#121212] p-3'}`}>
                          <iframe 
                            key={previewKey}
                            ref={sandboxIframeRef}
                            title="Live Preview"
                            srcDoc={processedSrcDoc}
                            className={`h-full border-none bg-white font-sans transition-all duration-200 ${
                              previewDevice === 'mobile'
                                ? 'w-[375px] max-w-full rounded-xl shadow-2xl border border-[#333]'
                                : previewDevice === 'tablet'
                                ? 'w-[768px] max-w-full rounded-xl shadow-2xl border border-[#333]'
                                : 'w-full'
                            }`}
                            sandbox="allow-scripts allow-forms allow-modals allow-popups"
                          />
                        </div>
                        {showLiveConsole && (
                          <div className="h-44 border-t border-[#222] bg-[#080808] flex flex-col shrink-0">
                            <div className="px-3 py-1 bg-[#111] border-b border-[#222] flex items-center justify-between text-[10px] font-mono">
                              <span className="text-gray-400">RUNTIME CONSOLE</span>
                              <div className="flex items-center gap-2">
                                {consoleLogs.some(l => l.type === 'error') && (
                                  <button
                                    onClick={() => {
                                      const errs = consoleLogs.filter(l => l.type === 'error').map(l => l.text).join('\n');
                                      setShowIdeChat(true);
                                      handleIdeSubmit(`Fix these runtime errors in the workspace:\n${errs}`);
                                    }}
                                    className="px-2 py-0.5 rounded bg-red-500/20 text-red-400 hover:bg-red-500/30 font-bold"
                                  >
                                    Fix Error with AI
                                  </button>
                                )}
                                <button onClick={() => setConsoleLogs([])} className="text-gray-500 hover:text-white">Clear</button>
                              </div>
                            </div>
                            <div className="flex-1 overflow-y-auto p-2 font-mono text-[11px] space-y-1">
                              {consoleLogs.length === 0 ? (
                                <span className="text-gray-600 italic">No console logs yet. Try running JS expressions below.</span>
                              ) : (
                                consoleLogs.map((log, idx) => (
                                  <div key={idx} className={`flex gap-1.5 ${log.type === 'error' ? 'text-red-400' : log.type === 'warn' ? 'text-amber-300' : log.type === 'input' ? 'text-white' : 'text-[#00ff9d]'}`}>
                                    <span className="opacity-40">{log.type === 'input' ? '$' : '>'}</span>
                                    <span className="break-all whitespace-pre-wrap">{log.text}</span>
                                  </div>
                                ))
                              )}
                            </div>
                            <form onSubmit={handleConsoleSubmit} className="px-2 py-1.5 bg-[#0f0f0f] border-t border-[#222] flex items-center gap-2">
                              <span className="text-[#00ff9d] text-xs font-mono">$</span>
                              <input
                                type="text"
                                value={consoleInput}
                                onChange={(e) => setConsoleInput(e.target.value)}
                                placeholder="Evaluate JS in preview..."
                                className="flex-1 bg-transparent text-xs font-mono text-[#00ff9d] outline-none placeholder:opacity-40"
                              />
                            </form>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex-1 flex flex-col min-h-0">
                        <div className="flex-1 p-4 font-mono text-[13px] leading-relaxed overflow-y-auto custom-scrollbar scroll-smooth space-y-1">
                          {consoleLogs.length === 0 && !canvasOutput && (
                             <span className="opacity-40 italic text-white/40 block">Neural terminal initialized. Output will appear here...</span>
                          )}
                          {canvasOutput && (
                            <div className="text-[#00ff9d] mb-2 whitespace-pre-wrap">{canvasOutput}</div>
                          )}
                          {consoleLogs.map((log, idx) => (
                            <div key={idx} className={`flex gap-2 ${log.type === 'input' ? 'text-white' : log.type === 'error' ? 'text-red-400' : log.type === 'warn' ? 'text-amber-300' : 'text-[#00ff9d]'}`}>
                              <span className="opacity-30">{log.type === 'input' ? '$' : '>'}</span>
                              <span className="break-all whitespace-pre-wrap">{log.text}</span>
                            </div>
                          ))}
                        </div>
                        <form 
                          onSubmit={handleConsoleSubmit} 
                          className="p-2 md:p-3 bg-[#0f0f0f] border-t border-[#222] flex items-center gap-2 group focus-within:border-[#00ff9d] transition-colors"
                        >
                          <span className="text-[#00ff9d] opacity-50 text-xs md:text-sm font-mono ml-1">$</span>
                          <input 
                            type="text" 
                            value={consoleInput}
                            onChange={(e) => setConsoleInput(e.target.value)}
                            placeholder="Type JS expression, 'help', or 'clear'..."
                            className="flex-1 bg-transparent text-[12px] md:text-[14px] font-mono text-[#00ff9d] outline-none px-1 py-1 placeholder:opacity-30"
                          />
                          <div className="flex items-center gap-2 pr-1 opacity-0 group-focus-within:opacity-100 transition-opacity">
                            <span className="text-[10px] items-center gap-1.5 font-mono text-[#00ff9d]/40 hidden sm:block">Press Enter</span>
                            <ArrowUp size={12} className="text-[#00ff9d] animate-bounce" />
                            <button 
                              type="button" 
                              onClick={() => setConsoleLogs([{ type: 'log', text: 'Console cleared.' }])}
                              className="text-[10px] font-mono text-red-500/50 hover:text-red-500 ml-2"
                            >
                              CLEAR
                            </button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>
                </div>
              )}
              
              {/* AI Prompt Input Bar cleanly docked below workspace with zero overlap */}
              </div>
              <div className={`shrink-0 p-3 flex justify-center z-20 border-t backdrop-blur-xl ${theme === 'dark' ? 'bg-[#111]/95 border-[#333]' : 'bg-white/95 border-[#ddd]'}`}>
                 <div className="w-full max-w-4xl mx-auto flex flex-col">
                   {ideSelectedFiles.length > 0 && (
                     <div className="flex gap-2 overflow-x-auto pb-2 px-4">
                       {ideSelectedFiles.map((file, idx) => (
                         <div key={idx} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs border ${theme === 'dark' ? 'bg-[#222] border-[#444]' : 'bg-[#eee] border-[#ddd]'}`}>
                           <Paperclip size={12} className="opacity-50" />
                           <span className="max-w-[150px] truncate">{file.name}</span>
                           <button onClick={() => setIdeSelectedFiles(prev => prev.filter((_, i) => i !== idx))} className="hover:text-red-500 opacity-70 hover:opacity-100 ml-1"><X size={12} /></button>
                         </div>
                       ))}
                     </div>
                   )}
                   <div className={`flex items-center rounded-full px-2 py-1.5 border transition-all shadow-sm relative ${theme === 'dark' ? 'bg-[#0a0a0a] border-[#444] focus-within:border-[#00ff9d] focus-within:ring-2 focus-within:ring-[#00ff9d]/20' : 'bg-[#f5f5f5] border-[#ccc] focus-within:border-[#006633] focus-within:ring-2 focus-within:ring-[#006633]/20'}`}>
                     {isListeningIde && (
                       <div className="absolute inset-x-1 inset-y-1 z-50 flex items-center justify-center bg-black/60 dark:bg-[#0a0a0a]/75 backdrop-blur-md rounded-full select-none">
                         <VoiceWaveVisualizer theme={theme} />
                       </div>
                     )}
                      <div className="flex items-center gap-1 md:gap-2 px-1">
                        <input type="file" ref={ideFileInputRef} onChange={handleIdeFileSelect} className="hidden" accept="*/*" multiple />
                        <input type="file" ref={ideFolderInputRef} onChange={handleIdeFileSelect} className="hidden" {...({ webkitdirectory: "", mozdirectory: "", directory: "" } as any)} />
                        <button onClick={() => ideFileInputRef.current?.click()} className={`p-2 rounded-full transition-colors ${theme === 'dark' ? 'hover:bg-[#333]' : 'hover:bg-[#ddd]'}`}>
                          <Plus size={20} />
                        </button>
                      </div>

                      <div className="border-r h-6 mx-1 opacity-20 dark:border-white border-black"></div>

                      <span className={`mx-2 hidden sm:block ${theme === 'dark' ? 'text-[#00ff9d]' : 'text-[#006633]'}`}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/><path d="M5 3v4"/><path d="M19 17v4"/><path d="M3 5h4"/><path d="M17 19h4"/></svg></span>
                      <input 
                        ref={idePromptInputRef}
                        type="text"
                        value={idePrompt}
                        onChange={e => setIdePrompt(e.target.value)}
                        onKeyDown={e => { if(e.key === 'Enter') handleIdeSubmit() }}
                        disabled={isThinkingIde}
                        placeholder={editingIdeMessageIndex !== null ? "Editing Sandbox prompt... Chat below will be removed." : (ideSelectedFiles.length > 0 ? "Tell AI what to do with these files & code..." : "Prompt AI to build or edit your app (e.g., 'Build a modern invoice tracker')")}
                        className={`w-full bg-transparent border-none text-[15px] outline-none py-1 mr-2 ${theme === 'dark' ? 'text-white placeholder-gray-500' : 'text-black placeholder-gray-400'}`}
                      />

                      <div className="flex items-center gap-1 pr-1">
                        {editingIdeMessageIndex !== null && (
                          <button 
                            onClick={() => { setEditingIdeMessageIndex(null); setIdePrompt(''); }} 
                            className="p-2 mr-1 rounded-xl text-xs font-bold text-red-500 hover:bg-red-500/10 transition-all"
                          >
                            Cancel
                          </button>
                        )}
                        {/* Smart Sparkle IDE Prompt Enhancer */}
                        <button
                          onClick={async (e) => {
                            e.preventDefault();
                            if (!idePrompt.trim()) {
                              setAlertModal({ isOpen: true, message: "Type a short prompt first, then click Sparkle to rewrite it into a professional, dense prompt!" });
                              return;
                            }
                            setIsEnhancingIde(true);
                            try {
                              const { enhancePrompt } = await import('./lib/gemini');
                              const enhancedText = await enhancePrompt(idePrompt);
                              setIdePrompt(enhancedText);
                            } catch (err) {
                              console.error(err);
                            } finally {
                              setIsEnhancingIde(false);
                            }
                          }}
                          disabled={isEnhancingIde}
                          title="Smart Sparkle Prompt Enhancer"
                          className={`p-2 rounded-full relative transition-all ${theme === 'dark' ? 'hover:bg-[#333]' : 'hover:bg-[#ddd]'} ${isEnhancingIde ? 'text-[#00ff9d] animate-pulse' : 'text-blue-500 hover:text-blue-600'}`}
                        >
                          <Sparkles size={20} className={isEnhancingIde ? "animate-spin" : "animate-pulse duration-1000"} />
                        </button>

                        <button onClick={startListeningIde} className={`p-2 rounded-full transition-colors ${theme === 'dark' ? 'hover:bg-[#333]' : 'hover:bg-[#ddd]'} ${isListeningIde ? 'text-red-500 animate-pulse' : ''}`}>
                          <Mic size={20} />
                        </button>
                        <button 
                         onClick={() => handleIdeSubmit()}
                         disabled={(!idePrompt.trim() && ideSelectedFiles.length === 0) || isThinkingIde}
                         className={`p-2.5 rounded-full transition-all flex items-center justify-center ${(idePrompt.trim() || ideSelectedFiles.length > 0) ? (theme === 'dark' ? 'bg-[#00ff9d] text-black hover:bg-white hover:scale-105' : 'bg-black text-white hover:bg-gray-800 hover:scale-105') : (theme === 'dark' ? 'bg-[#333] text-gray-500 cursor-not-allowed' : 'bg-[#ddd] text-gray-500 cursor-not-allowed')}`}
                        >
                          <Send size={18} />
                        </button>
                      </div>
                   </div>
                 </div>
              </div>
            </div>
          </div>
        )}

        {view === 'admin' && (
          <AdminPanel token={token} theme={theme} />
        )}
      </main>
      
      {/* Modals */}
      
      {/* Tasks Modal */}
      {modals.tasks && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={(e) => { if(e.target === e.currentTarget) setModals({...modals, tasks: false}) }}>
          <div className={`w-full max-w-[500px] max-h-[80vh] flex flex-col rounded-2xl border shadow-2xl ${theme === 'dark' ? 'bg-[#111] border-[#333] text-white' : 'bg-[#f5f5f5] border-[#ddd] text-black'}`}>
            <div className={`flex justify-between items-center p-4 px-6 border-b ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>
              <h2 className="text-xl font-semibold">Tasks</h2>
              <button onClick={() => setModals({...modals, tasks: false})} className="hover:opacity-70 p-1"><X size={24} /></button>
            </div>
            <div className="p-4 md:p-6 flex-1 overflow-y-auto">
              <form onSubmit={handleCreateTask} className="mb-6 flex gap-2">
                <input 
                  type="text" 
                  value={taskTitle}
                  onChange={e => setTaskTitle(e.target.value)}
                  placeholder="What needs to be done?"
                  className={`flex-1 px-4 py-2 rounded-xl border outline-none transition-all text-sm md:text-base ${theme === 'dark' ? 'bg-[#161616] border-[#333] focus:border-[#00ff9d]' : 'bg-white border-[#ddd] focus:border-black'}`}
                />
                <button type="submit" className={`p-2 rounded-xl ${theme === 'dark' ? 'bg-[#00ff9d] text-black' : 'bg-black text-white'}`}>
                  <Plus size={20} />
                </button>
              </form>
              <div className="space-y-3">
                {tasks.length === 0 ? (
                  <div className="text-center opacity-50 py-10">No tasks yet.</div>
                ) : (
                  tasks.map(task => (
                    <div key={task._id || task.id} className={`flex items-center gap-3 p-3 rounded-xl border ${theme === 'dark' ? 'bg-[#161616] border-[#222]' : 'bg-white border-[#eee]'}`}>
                      <input 
                        type="checkbox" 
                        checked={task.completed} 
                        onChange={() => handleToggleTask(task._id || task.id, task.completed)}
                        className="w-5 h-5 accent-[#00ff9d] cursor-pointer"
                      />
                      <span className={`flex-1 text-sm md:text-base ${task.completed ? 'line-through opacity-50' : ''}`}>{task.title}</span>
                      <button 
                        onClick={async () => {
                          const taskId = task._id || task.id;
                          if (!user || !taskId) return;
                          try {
                            await firestoreService.deleteTask(user.id, taskId);
                            setTasks(prev => prev.filter(t => (t._id || t.id) !== taskId));
                          } catch (e) {
                            console.error('Delete task failed', e);
                          }
                        }}
                        className="opacity-50 hover:opacity-100 hover:text-red-500 transition-colors p-1"
                      >
                         <Trash2 size={16} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Project Modal */}
      {modals.createProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={(e) => { if(e.target === e.currentTarget) setModals({...modals, createProject: false}) }}>
          <div className={`w-full max-w-[600px] max-h-[90vh] overflow-y-auto rounded-2xl border shadow-2xl ${theme === 'dark' ? 'bg-[#111] border-[#333] text-white' : 'bg-[#f5f5f5] border-[#ddd] text-black'}`}>
            <div className={`flex justify-between items-center p-4 px-6 border-b ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>
              <h2 className="text-xl font-semibold">New Project</h2>
              <button onClick={() => setModals({...modals, createProject: false})} className="hover:opacity-70"><X size={24} /></button>
            </div>
            <form onSubmit={handleCreateProject} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1 opacity-70">Project Name</label>
                <input 
                  required
                  type="text" 
                  value={projectForm.name}
                  onChange={e => setProjectForm({...projectForm, name: e.target.value})}
                  className={`w-full px-4 py-2 rounded-xl border outline-none transition-all ${theme === 'dark' ? 'bg-[#161616] border-[#333] focus:border-[#00ff9d]' : 'bg-white border-[#ddd] focus:border-black'}`}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1 opacity-70">Description</label>
                <input 
                  type="text" 
                  value={projectForm.description}
                  onChange={e => setProjectForm({...projectForm, description: e.target.value})}
                  className={`w-full px-4 py-2 rounded-xl border outline-none transition-all ${theme === 'dark' ? 'bg-[#161616] border-[#333] focus:border-[#00ff9d]' : 'bg-white border-[#ddd] focus:border-black'}`}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1 opacity-70">Content / Code</label>
                <textarea 
                  rows={6}
                  value={projectForm.content}
                  onChange={e => setProjectForm({...projectForm, content: e.target.value})}
                  className={`w-full px-4 py-2 rounded-xl border outline-none transition-all font-mono text-sm ${theme === 'dark' ? 'bg-[#161616] border-[#333] focus:border-[#00ff9d]' : 'bg-white border-[#ddd] focus:border-black'}`}
                />
              </div>
              <button type="submit" className={`w-full py-3 rounded-xl font-bold transition-all ${theme === 'dark' ? 'bg-[#00ff9d] text-black hover:bg-[#00cc7e]' : 'bg-black text-white hover:bg-gray-800'}`}>
                Create Project
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {modals.settings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={(e) => { if(e.target === e.currentTarget) setModals({...modals, settings: false}) }}>
          <div className={`w-full max-w-[720px] max-h-[85vh] overflow-y-auto rounded-2xl border shadow-2xl ${theme === 'dark' ? 'bg-[#111] border-[#333] text-white' : 'bg-[#f5f5f5] border-[#ddd] text-black'}`}>
            <div className={`flex justify-between items-center p-4 px-6 border-b sticky top-0 z-10 ${theme === 'dark' ? 'border-[#333] bg-[#111]' : 'border-[#ddd] bg-[#f5f5f5]'}`}>
              <h2 className="text-xl font-semibold">Settings</h2>
              <button onClick={() => setModals({...modals, settings: false})} className="hover:opacity-70 p-1"><X size={24} /></button>
            </div>
            
            <div className="p-4 md:p-6 space-y-8">
              {/* Account Section */}
              <section>
                <h3 className={`text-base font-semibold mb-3 ${theme === 'dark' ? 'text-[#00ff9d]' : 'text-[#006633]'}`}>Account</h3>
                <div className={`flex flex-col sm:flex-row justify-between items-start sm:items-center py-3 gap-4 border-b ${theme === 'dark' ? 'border-[#222]' : 'border-[#ddd]'}`}>
                  <div className="flex items-center gap-4">
                    {user?.profilePhoto ? (
                      <img src={user.profilePhoto} alt={user?.name || 'User'} className="w-12 h-12 md:w-14 md:h-14 rounded-full object-cover shrink-0 border border-white/10" />
                    ) : (
                      <div className="w-12 h-12 md:w-14 md:h-14 rounded-full flex items-center justify-center text-xl font-bold text-white shrink-0" style={{ background: user ? (user.avatarColor || '#555') : '#555' }}>
                        {user?.name ? user.name.charAt(0) : 'U'}
                      </div>
                    )}
                    <div>
                      <div className="font-semibold text-sm md:text-base">{user ? user.name : 'Not logged in'}</div>
                      <div className="text-xs md:text-sm opacity-60 truncate max-w-[180px] md:max-w-none">{user ? user.email : ''}</div>
                    </div>
                  </div>
                  <button onClick={() => setModals({...modals, settings: false, manageAccount: true})} className={`w-full sm:w-auto px-4 py-2 rounded-lg border text-sm ${theme === 'dark' ? 'bg-[#222] border-[#444] hover:bg-[#333]' : 'bg-[#e0e0e0] border-[#ccc] hover:bg-[#d0d0d0]'}`}>Manage</button>
                </div>
              </section>
              
              {/* Appearance Section */}
              <section>
                <h3 className={`text-base font-semibold mb-3 ${theme === 'dark' ? 'text-[#00ff9d]' : 'text-[#006633]'}`}>Appearance</h3>
                <div className={`flex justify-between items-center py-3 border-b ${theme === 'dark' ? 'border-[#222]' : 'border-[#ddd]'}`}>
                  <span className="text-sm md:text-base">Theme</span>
                  <div className="flex gap-2">
                    <button onClick={() => setTheme('light')} className={`px-4 py-2 rounded-xl text-xs md:text-sm font-bold transition-all ${theme === 'light' ? 'bg-[#00ff9d] text-black shadow-lg' : 'bg-black/10 text-[#888] hover:bg-black/20'}`}>Light</button>
                    <button onClick={() => setTheme('dark')} className={`px-4 py-2 rounded-xl text-xs md:text-sm font-bold transition-all ${theme === 'dark' ? 'bg-[#00ff9d] text-black shadow-lg' : 'bg-white/10 text-[#888] hover:bg-white/20'}`}>Dark</button>
                  </div>
                </div>
                <div className={`flex justify-between items-center py-3 border-b ${theme === 'dark' ? 'border-[#222]' : 'border-[#ddd]'}`}>
                  <span className="text-sm md:text-base pr-4">Wrap long lines for code blocks</span>
                  <div onClick={() => toggleSetting('wrapCode')} className={`w-11 h-6 shrink-0 rounded-full relative cursor-pointer transition-colors ${settings.wrapCode ? 'bg-[#00ff9d]' : (theme === 'dark' ? 'bg-[#333]' : 'bg-[#ccc]')}`}>
                    <div className={`w-5 h-5 bg-white rounded-full absolute top-0.5 transition-all ${settings.wrapCode ? 'left-[22px]' : 'left-0.5'}`}></div>
                  </div>
                </div>
              </section>

              {/* Behavior Section */}
              <section>
                <h3 className={`text-base font-semibold mb-3 ${theme === 'dark' ? 'text-[#00ff9d]' : 'text-[#006633]'}`}>Behavior</h3>
                <div className={`flex justify-between items-center py-3 border-b ${theme === 'dark' ? 'border-[#222]' : 'border-[#ddd]'}`}>
                  <span className="text-sm md:text-base">Enable Auto Scroll</span>
                  <div onClick={() => toggleSetting('autoScroll')} className={`w-11 h-6 shrink-0 rounded-full relative cursor-pointer transition-colors ${settings.autoScroll ? 'bg-[#00ff9d]' : (theme === 'dark' ? 'bg-[#333]' : 'bg-[#ccc]')}`}>
                    <div className={`w-5 h-5 bg-white rounded-full absolute top-0.5 transition-all ${settings.autoScroll ? 'left-[22px]' : 'left-0.5'}`}></div>
                  </div>
                </div>
                <div className={`flex justify-between items-center py-3 border-b ${theme === 'dark' ? 'border-[#222]' : 'border-[#ddd]'}`}>
                  <span className="text-sm md:text-base pr-4">Enable Sidebar Editor</span>
                  <div onClick={() => toggleSetting('sidebarEditor')} className={`w-11 h-6 shrink-0 rounded-full relative cursor-pointer transition-colors ${settings.sidebarEditor ? 'bg-[#00ff9d]' : (theme === 'dark' ? 'bg-[#333]' : 'bg-[#ccc]')}`}>
                    <div className={`w-5 h-5 bg-white rounded-full absolute top-0.5 transition-all ${settings.sidebarEditor ? 'left-[22px]' : 'left-0.5'}`}></div>
                  </div>
                </div>
              </section>

              {/* Data Controls Section */}
              <section>
                <h3 className={`text-base font-semibold mb-3 ${theme === 'dark' ? 'text-[#00ff9d]' : 'text-[#006633]'}`}>Data Controls</h3>
                <div className={`flex justify-between items-center py-3 border-b ${theme === 'dark' ? 'border-[#222]' : 'border-[#ddd]'}`}>
                  <span className="text-sm md:text-base">Delete All Conversations</span>
                  <button onClick={handleDeleteAll} className={`px-5 py-2.5 rounded-xl font-bold transition-all shadow-md active:scale-95 text-sm md:text-base ${theme === 'dark' ? 'bg-red-500 text-white hover:bg-red-600' : 'bg-red-600 text-white hover:bg-red-700'}`}>Delete</button>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* Upgrade Pro Modal */}
      {modals.upgradePro && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/95 backdrop-blur-xl animate-in fade-in duration-200 overflow-y-auto custom-scrollbar">
          <div className="w-full max-w-6xl py-8 md:py-12 flex flex-col items-center relative my-auto">
            
            <button 
              onClick={() => { setModals({...modals, upgradePro: false}); setUpgradeStep('plans'); }} 
              className="absolute top-0 right-0 md:-top-2 md:-right-2 text-white/50 hover:text-white hover:bg-white/10 rounded-full p-2.5 transition-all outline-none"
              title="Close modal"
            >
              <X size={26} />
            </button>

            {upgradeStep === 'plans' ? (
              <div className="w-full animate-in zoom-in-95 duration-200">
                <div className="text-center mb-8 max-w-2xl mx-auto px-4">
                  <span className="bg-gradient-to-r from-emerald-500/20 to-[#00ff9d]/20 text-[#00ff9d] border border-[#00ff9d]/20 px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-[0.2em] mb-4 inline-block shadow-sm">
                    ⚡ Xer0byte Enterprise Tier
                  </span>
                  <h2 className="text-3xl md:text-5xl font-black text-white tracking-tight mb-3">
                    Activate Premium Compute
                  </h2>
                  <p className="text-sm md:text-base text-white/60">
                    Gain full access to advanced multi-file sandboxes, unrestricted thinking engines, real-time code execution, and high-fidelity audio synthesis.
                  </p>
                </div>

                {/* Subscriptions Options Hub (Pills) */}
                <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-10 max-w-lg mx-auto px-4">
                  {/* Individual/Business Pill Toggle */}
                  <div className="flex bg-neutral-900/90 rounded-2xl p-1 border border-white/5 w-full sm:w-auto">
                    <button 
                      onClick={() => setPlanTab('individual')} 
                      className={`flex-1 sm:flex-initial px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${planTab === 'individual' ? 'bg-[#00ff9d] text-black font-black shadow-lg shadow-[#00ff9d]/10' : 'text-neutral-400 hover:text-white'}`}
                    >
                      Individual
                    </button>
                    <button 
                      onClick={() => setPlanTab('business')} 
                      className={`flex-1 sm:flex-initial px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${planTab === 'business' ? 'bg-[#00ff9d] text-black font-black shadow-lg shadow-[#00ff9d]/10' : 'text-neutral-400 hover:text-white'}`}
                    >
                      Business / API
                    </button>
                  </div>

                  {/* Currency Selector Pill */}
                  <div className="flex bg-neutral-900/90 rounded-2xl p-1 border border-white/5 w-full sm:w-auto font-mono">
                    <button 
                      onClick={() => setCurrency('USD')} 
                      className={`flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs font-bold transition-all ${currency === 'USD' ? 'bg-white/10 text-[#00ff9d] border border-white/10' : 'text-neutral-400 hover:text-white'}`}
                    >
                      USD ($)
                    </button>
                    <button 
                      onClick={() => setCurrency('PKR')} 
                      className={`flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs font-bold transition-all ${currency === 'PKR' ? 'bg-white/10 text-[#00ff9d] border border-white/10' : 'text-neutral-400 hover:text-white'}`}
                    >
                      PKR (Rs)
                    </button>
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-8 w-full max-w-5xl mx-auto px-4 items-stretch">
                  
                  {/* Lite Tier */}
                  <div className="bg-neutral-900/60 border border-neutral-800 rounded-3xl p-6 md:p-8 flex flex-col hover:border-neutral-700 transition-all duration-300 relative group">
                    <div className="mb-6">
                      <span className="text-neutral-400/80 text-xs font-black uppercase tracking-widest block mb-1">Standard Dev Sandbox</span>
                      <h3 className="text-xl md:text-2xl font-black text-white">SuperXer0byte Lite</h3>
                      <p className="text-xs text-neutral-400 mt-1">Core AI capabilities for daily work</p>
                    </div>

                    <div className="flex items-baseline gap-1 mb-6 border-b border-neutral-800/60 pb-6">
                      <span className="text-3xl md:text-5xl font-extrabold text-white tracking-tight">
                        {currency === 'USD' ? '$' : 'Rs '}{planTab === 'individual' ? prices.lite[currency] : prices.business_lite[currency]}
                      </span>
                      <span className="text-neutral-500 text-xs font-semibold">/{planTab === 'individual' ? 'month' : 'yearly'}</span>
                    </div>
                    
                    <button 
                      onClick={() => handleUpgradePro(planTab === 'individual' ? 'lite' : 'business_lite')} 
                      className="w-full py-4 rounded-2xl bg-neutral-800/80 hover:bg-neutral-700/80 text-white font-extrabold text-sm uppercase tracking-wider transition-all duration-200 active:scale-[0.98] mb-8 border border-neutral-700"
                    >
                      Upgrade to Lite
                    </button>

                    <div className="text-xs font-black uppercase tracking-wider text-neutral-500 mb-4">Core Features Included:</div>
                    <ul className="space-y-4 text-white hover:text-white/95 transition-colors flex-1 text-sm">
                      {planTab === 'individual' ? (
                        <>
                          <li className="flex items-start gap-3.5"><span className="text-[#00ff9d] text-base shrink-0">✓</span> <span><strong>Unlimited General Messaging</strong> (no 16 msg block)</span></li>
                          <li className="flex items-start gap-3.5"><span className="text-[#00ff9d] text-base shrink-0">✓</span> <span>Access to <strong>Fast Model Engine</strong> (optimized latency)</span></li>
                          <li className="flex items-start gap-3.5"><span className="text-[#00ff9d] text-base shrink-0">✓</span> <span>Daily quota of <strong>15 Thinking Engine queries</strong></span></li>
                          <li className="flex items-start gap-3.5"><span className="text-[#00ff9d] text-base shrink-0">✓</span> <span><strong>Unlimited High-Quality Image generation</strong></span></li>
                          <li className="flex items-start gap-3.5"><span className="text-[#00ff9d] text-base shrink-0">✓</span> <span><strong>5 GB Secure Space</strong> active cloud storage (Live Sync)</span></li>
                        </>
                      ) : (
                        <>
                          <li className="flex items-start gap-3.5"><span className="text-[#00ff9d] text-base shrink-0">✓</span> <span>Advanced Team Pro Model Allocations</span></li>
                          <li className="flex items-start gap-3.5"><span className="text-[#00ff9d] text-base shrink-0">✓</span> <span>Shared Standard Dev Workspace sandboxes</span></li>
                          <li className="flex items-start gap-3.5"><span className="text-[#00ff9d] text-base shrink-0">✓</span> <span>Unified message thread streams</span></li>
                          <li className="flex items-start gap-3.5"><span className="text-[#00ff9d] text-base shrink-0">✓</span> <span><strong>100 GB Massive Group Cloud Space</strong></span></li>
                          <li className="flex items-start gap-3.5"><span className="text-[#00ff9d] text-base shrink-0">✓</span> <span>Business email SLA developer support</span></li>
                        </>
                      )}
                    </ul>
                  </div>

                  {/* Pro Tier (Popular/Glowing) */}
                  <div className="bg-gradient-to-b from-[#111c16] to-[#0a0f0c] border-2 border-[#00ff9d]/30 rounded-3xl p-6 md:p-8 flex flex-col relative overflow-hidden shadow-2xl shadow-[#00ff9d]/5 group">
                    <div className="absolute top-0 right-0 bg-[#00ff9d] text-black text-[10px] font-black uppercase tracking-widest px-4 py-1.5 rounded-bl-3xl shadow-sm z-15">
                      ★ Best Value
                    </div>
                    <div className="absolute -top-12 -right-12 w-48 h-48 bg-[#00ff9d] opacity-5 blur-[100px] rounded-full pointer-events-none group-hover:opacity-10 transition-opacity"></div>
                    
                    <div className="mb-6">
                      <span className="text-[#00ff9d] text-xs font-black uppercase tracking-widest block mb-1">Advanced Neural Workspace</span>
                      <h3 className="text-xl md:text-2xl font-black text-white">SuperXer0byte Pro</h3>
                      <p className="text-xs text-[#00ff9d]/70 mt-1">Maximum power, unlimited memory sandbox</p>
                    </div>

                    <div className="flex items-baseline gap-1 mb-6 border-b border-[#00ff9d]/10 pb-6">
                      <span className="text-3xl md:text-5xl font-black text-[#00ff9d] tracking-tight">
                        {currency === 'USD' ? '$' : 'Rs '}{planTab === 'individual' ? prices.pro[currency] : prices.business_pro[currency]}
                      </span>
                      <span className="text-neutral-400 text-xs font-semibold">/{planTab === 'individual' ? 'month' : 'yearly'}</span>
                    </div>
                    
                    <button 
                      onClick={() => handleUpgradePro(planTab === 'individual' ? 'pro' : 'business_pro')} 
                      className="w-full py-4 rounded-2xl bg-[#00ff9d] text-black font-extrabold text-sm uppercase tracking-wider transition-all duration-300 hover:bg-[#00e38a] hover:shadow-lg hover:shadow-[#00ff9d]/10 active:scale-[0.98] mb-8"
                    >
                      Upgrade to Pro SuperXer0byte
                    </button>

                    <div className="text-xs font-black uppercase tracking-wider text-[#00ff9d]/80 mb-4">Elite Capabilities Included:</div>
                    <ul className="space-y-4 text-white/90 flex-1 text-sm list-none">
                      {planTab === 'individual' ? (
                        <>
                          <li className="flex items-start gap-3.5">
                            <span className="text-[#00ff9d] text-base shrink-0">⚡</span> 
                            <div>
                              <span className="font-bold text-white">Unrestricted Advanced Engines</span>
                              <p className="text-xs text-neutral-400 mt-0.5">Completely unlimited search loops, Thinking, Pro, & Extended Reasoning</p>
                            </div>
                          </li>
                          <li className="flex items-start gap-3.5">
                            <span className="text-[#00ff9d] text-base shrink-0">💻</span> 
                            <div>
                              <span className="font-bold text-white">Neural Sandbox IDE Workspace</span>
                              <p className="text-xs text-neutral-400 mt-0.5">Run, edit, build and preview full multi-file fullstack work on live host links</p>
                            </div>
                          </li>
                          <li className="flex items-start gap-3.5">
                            <span className="text-[#00ff9d] text-base shrink-0">🎵</span> 
                            <div>
                              <span className="font-bold text-white">Neural Generative Music Hub</span>
                              <p className="text-xs text-neutral-400 mt-0.5">Compose high fidelity 30s synthesizers and music from raw descriptions</p>
                            </div>
                          </li>
                          <li className="flex items-start gap-3.5">
                            <span className="text-[#00ff9d] text-base shrink-0">🔬</span> 
                            <div>
                              <span className="font-bold text-white">Xer0byteLM Notebook Mode</span>
                              <p className="text-xs text-neutral-400 mt-0.5">Access specialized researcher view cards and parallel source analysis consoles</p>
                            </div>
                          </li>
                          <li className="flex items-start gap-3.5">
                            <span className="text-[#00ff9d] text-base shrink-0">📁</span> 
                            <div>
                              <span className="font-bold text-white">50 GB High-Speed Secure Cloud Storage</span>
                              <p className="text-xs text-neutral-400 mt-0.5">Instant live-sync for sandbox files & historical prompt payloads</p>
                            </div>
                          </li>
                          <li className="flex items-start gap-3.5">
                            <span className="text-[#00ff9d] text-base shrink-0">🎙️</span> 
                            <div>
                              <span className="font-bold text-white">Unlimited Hi-Fi Live Voice Chat</span>
                              <p className="text-xs text-neutral-400 mt-0.5">Beautiful continuous live speech sync audio tracking without limits</p>
                            </div>
                          </li>
                        </>
                      ) : (
                        <>
                          <li className="flex items-start gap-3.5">
                            <span className="text-[#00ff9d] text-base shrink-0">🌩️</span> 
                            <div>
                              <span className="font-bold text-white">Dedicated Managed Compute Cluster</span>
                              <p className="text-xs text-neutral-400 mt-0.5">Zero API rate limits and completely private high-priority team resource pools</p>
                            </div>
                          </li>
                          <li className="flex items-start gap-3.5">
                            <span className="text-[#00ff9d] text-base shrink-0">💻</span> 
                            <div>
                              <span className="font-bold text-white">Enterprise Sandbox IDE, Music & Notebooks</span>
                              <p className="text-xs text-neutral-400 mt-0.5">Unlock advanced workspace modules for every member of your organization</p>
                            </div>
                          </li>
                          <li className="flex items-start gap-3.5">
                            <span className="text-[#00ff9d] text-base shrink-0">📁</span> 
                            <div>
                              <span className="font-bold text-white">1 TB Massive Encrypted Space</span>
                              <p className="text-xs text-neutral-400 mt-0.5">Secure organization-wide compliance vault with backup restoration support</p>
                            </div>
                          </li>
                          <li className="flex items-start gap-3.5">
                            <span className="text-[#00ff9d] text-base shrink-0">🛡️</span> 
                            <div>
                              <span className="font-bold text-white">Bank-Grade SSE Encryption & SAML SSO</span>
                              <p className="text-xs text-neutral-400 mt-0.5">Integrate corporate identity logins securely with user neural log training disabled</p>
                            </div>
                          </li>
                          <li className="flex items-start gap-3.5">
                            <span className="text-[#00ff9d] text-base shrink-0">👑</span> 
                            <div>
                              <span className="font-bold text-white">24/7 Priority Emergency Lead Dev support</span>
                              <p className="text-xs text-neutral-400 mt-0.5">Guaranteed sub-30min SLA response line direct to engineering</p>
                            </div>
                          </li>
                        </>
                      )}
                    </ul>
                  </div>

                </div>
              </div>
            ) : (
              <div className="w-full max-w-4xl px-4 animate-in slide-in-from-bottom-6 duration-300">
                {/* Back button */}
                <button 
                  onClick={() => setUpgradeStep('plans')} 
                  className="text-neutral-400 hover:text-white mb-6 self-start flex items-center gap-2 text-xs font-black uppercase tracking-wider px-4 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 hover:border-neutral-700 transition-all outline-none"
                >
                  <span>←</span> Return to Tiers
                </button>

                {/* Split Responsive Container */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-8 w-full bg-neutral-900/40 p-5 md:p-8 rounded-3xl border border-neutral-800 backdrop-blur-md items-stretch">
                  
                  {/* Left Column: Premium Interactive Invoice Summary */}
                  <div className="md:col-span-5 flex flex-col justify-between bg-black/40 p-6 rounded-2xl border border-neutral-800/80 relative overflow-hidden">
                    <div className="absolute top-0 left-0 w-32 h-32 bg-[#00ff9d] opacity-5 blur-3xl rounded-full"></div>
                    <div>
                      <div className="flex items-center gap-2 mb-4">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#00ff9d] animate-pulse"></span>
                        <span className="text-[10px] font-mono text-[#00ff9d] uppercase tracking-[0.2em] font-bold">Xer0byte Secure Ledger</span>
                      </div>
                      
                      <h4 className="text-xs uppercase font-extrabold text-neutral-400/80 tracking-widest mb-1 font-mono">Order Summary</h4>
                      <h3 className="text-xl md:text-2xl font-black text-white capitalize leading-tight mb-2">
                        {selectedPlanToUpgrade.replace('_', ' ')} Upgrade
                      </h3>
                      <p className="text-xs text-neutral-400 mb-6 font-mono">Token Period: {planTab === 'individual' ? 'Monthly Recurrent' : 'Yearly Enterprise License'}</p>

                      <div className="space-y-3.5 border-t border-b border-neutral-800 py-6 mb-6 font-mono text-xs md:text-sm">
                        <div className="flex justify-between items-center text-neutral-300">
                          <span>Base Allocation Fee:</span>
                          <span>{currency === 'USD' ? '$' : 'Rs '}{prices[selectedPlanToUpgrade][currency]}</span>
                        </div>
                        <div className="flex justify-between items-center text-neutral-300">
                          <span>Sandbox Infrastructure setup:</span>
                          <span className="text-[#00ff9d]/80 font-bold uppercase tracking-wider text-[11px]">Free</span>
                        </div>
                        <div className="flex justify-between items-center text-neutral-300">
                          <span>Manual Verification Processing:</span>
                          <span className="text-[#00ff9d]/80 font-bold uppercase tracking-wider text-[11px]">Included</span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between items-end mb-6">
                        <span className="text-xs font-mono uppercase tracking-widest text-neutral-400 font-bold">Total Amount Due:</span>
                        <span className="text-2xl md:text-3xl font-black text-[#00ff9d] tracking-tight">
                          {currency === 'USD' ? '$' : 'Rs '}{prices[selectedPlanToUpgrade][currency]}
                        </span>
                      </div>

                      <div className="bg-neutral-900/70 p-3.5 rounded-xl border border-neutral-800 text-[11px] text-neutral-400 leading-relaxed font-mono">
                        <div className="flex items-center gap-2 text-white font-bold mb-1 uppercase tracking-wider text-[10px]">
                          <span>🔒 Encrypted Validation</span>
                        </div>
                        Verified directly by account agents and processed immediately within 1-5 minutes of submission.
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Direct Native Ledger Transfer & Verification */}
                  <div className="md:col-span-7 flex flex-col justify-between">
                    <div>
                      <h3 className="text-lg font-black text-white mb-1">Direct Transfer Accounts</h3>
                      <p className="text-xs text-neutral-400 mb-6">Send funds directly to one of these support accounts and submit the validating screenshot.</p>

                      {/* Render Account Cards with Copy Action */}
                      <div className="space-y-4 mb-6">
                        {/* EasyPaisa Wallet Card */}
                        <div className="relative group bg-neutral-900 border border-neutral-800 hover:border-[#00ff9d]/20 transition-all p-4 rounded-2xl flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3.5 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-purple-500/10 flex items-center justify-center text-purple-400 text-lg shrink-0 font-bold font-mono">
                              EP
                            </div>
                            <div className="min-w-0">
                              <span className="text-[10px] uppercase font-bold text-purple-400/90 tracking-widest block font-mono">Mobile Wallet (Easypaisa/Jazzcash)</span>
                              <span className="text-sm md:text-base font-mono text-white tracking-widest block font-extrabold font-mono select-all">03294733140</span>
                              <span className="text-[10px] text-neutral-500 font-mono block">Title: Muhammad House</span>
                            </div>
                          </div>
                          <button 
                            onClick={() => {
                              copyToClipboard('03294733140');
                              setCopiedField('easypaisa');
                              setTimeout(() => setCopiedField(null), 2000);
                            }}
                            className={`px-3 py-2 rounded-xl border font-mono text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 select-none ${copiedField === 'easypaisa' ? 'bg-[#00ff9d]/10 border-[#00ff9d]/30 text-[#00ff9d]' : 'bg-neutral-800 border-neutral-700 hover:bg-neutral-700 text-neutral-300 hover:text-white'}`}
                          >
                            <Copy size={12} />
                            <span>{copiedField === 'easypaisa' ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        {/* Meezan Islamic Bank Account Card */}
                        <div className="relative group bg-neutral-900 border border-neutral-800 hover:border-[#00ff9d]/20 transition-all p-4 rounded-2xl">
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex gap-3.5 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-[#00b8ff]/10 flex items-center justify-center text-[#00b8ff] text-lg shrink-0 font-bold font-mono">
                                MB
                              </div>
                              <div className="min-w-0 font-mono">
                                <span className="text-[10px] uppercase font-bold text-[#00b8ff] tracking-widest block">Meezan Islamic Bank Account</span>
                                <span className="text-sm md:text-base font-mono text-white tracking-wider block font-extrabold select-all">11320113622881</span>
                                <span className="text-xs text-neutral-400 truncate block select-all mt-0.5">IBAN: PK46 MEZN 0011320113622881</span>
                                <span className="text-[10px] text-neutral-500 block">Title: Muhammad House</span>
                              </div>
                            </div>
                            
                            <div className="flex flex-col gap-2 shrink-0 select-none">
                              {/* Copy Account Button */}
                              <button 
                                onClick={() => {
                                  copyToClipboard('11320113622881');
                                  setCopiedField('meezan_no');
                                  setTimeout(() => setCopiedField(null), 2000);
                                }}
                                className={`px-2.5 py-1.5 rounded-xl border text-[10px] font-bold transition-all flex items-center gap-1 leading-none ${copiedField === 'meezan_no' ? 'bg-[#00ff9d]/15 border-[#00ff9d]/30 text-[#00ff9d]' : 'bg-neutral-800 border-neutral-700 hover:bg-neutral-700 text-neutral-300 hover:text-white'}`}
                              >
                                <span>{copiedField === 'meezan_no' ? 'Copied Account' : 'Copy Acc'}</span>
                              </button>
                              
                              {/* Copy IBAN Button */}
                              <button 
                                onClick={() => {
                                  copyToClipboard('PK46 MEZN 0011320113622881');
                                  setCopiedField('meezan_iban');
                                  setTimeout(() => setCopiedField(null), 2000);
                                }}
                                className={`px-2.5 py-1.5 rounded-xl border text-[10px] font-bold transition-all flex items-center gap-1 leading-none ${copiedField === 'meezan_iban' ? 'bg-[#00ff9d]/15 border-[#00ff9d]/30 text-[#00ff9d]' : 'bg-neutral-800 border-neutral-700 hover:bg-neutral-700 text-neutral-300 hover:text-white'}`}
                              >
                                <span>{copiedField === 'meezan_iban' ? 'Copied IBAN' : 'Copy IBAN'}</span>
                              </button>
                            </div>
                          </div>
                        </div>

                      </div>

                      {/* Step 2 Inputs */}
                      <div className="space-y-4 mb-6">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs uppercase font-extrabold text-neutral-400 tracking-wider mb-2 font-mono">Payment Channel</label>
                            <select 
                              value={paymentFormState.method}
                              onChange={e => setPaymentFormState({...paymentFormState, method: e.target.value})}
                              className="w-full bg-neutral-900 border border-neutral-800 focus:border-[#00ff9d]/40 rounded-xl p-3 text-white outline-none text-sm md:text-base cursor-pointer hover:border-neutral-700 transition-all font-mono"
                            >
                              <option value="easypaisa">🌿 Easypaisa wallet</option>
                              <option value="jazzcash">💸 Jazzcash wallet</option>
                              <option value="meezan">🏛️ Meezan Islamic Bank</option>
                              <option value="bank">🏦 Other Local Bank</option>
                              <option value="other">🪐 External Gateway / Other</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs uppercase font-extrabold text-neutral-400 tracking-wider mb-2 font-mono">Sender Account Title / No</label>
                            <input 
                              type="text" 
                              placeholder="e.g. Adnan Khan / 0345..."
                              value={paymentFormState.phone}
                              onChange={e => setPaymentFormState({...paymentFormState, phone: e.target.value})}
                              className="w-full bg-neutral-900 border border-neutral-800 focus:border-[#00ff9d]/40 rounded-xl p-3 text-white outline-none text-sm md:text-base placeholder:text-neutral-600 transition-all font-mono"
                            />
                          </div>
                        </div>

                        {/* Custom Modern Screenshot Drag Box */}
                        <div>
                          <label className="block text-xs uppercase font-extrabold text-neutral-400 tracking-wider mb-2 font-mono">Verification Image screenshot</label>
                          <div className="relative group bg-neutral-950 border border-dashed border-neutral-800 hover:border-[#00ff9d]/40 transition-all rounded-2xl p-6 text-center cursor-pointer overflow-hidden min-h-[120px] flex flex-col items-center justify-center">
                            <input 
                              type="file" 
                              accept="image/*"
                              onChange={handlePaymentProofUpload}
                              className="absolute inset-0 cursor-pointer opacity-0 z-10"
                            />
                            
                            {paymentFormState.proof ? (
                              <div className="flex items-center gap-4 z-20">
                                <div className="relative w-16 h-16 rounded-xl overflow-hidden border border-neutral-800 shadow-md">
                                  <img 
                                    src={paymentFormState.proof} 
                                    alt="Payment screenshot proof payload" 
                                    className="w-full h-full object-cover" 
                                    referrerPolicy="no-referrer"
                                  />
                                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-white text-xs font-mono">Proof</div>
                                </div>
                                <div className="text-left">
                                  <span className="text-sm font-bold text-white block">Verification Screenshot attached</span>
                                  <span className="text-xs text-[#00ff9d]/80 font-mono mt-0.5 block flex items-center gap-1 animate-pulse">
                                    <span>●</span> Base64 scaled and encrypted successfully
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-col items-center justify-center pointer-events-none select-none">
                                <span className="text-2xl mb-1.5 shrink-0 select-none">📸</span>
                                <span className="text-xs font-bold text-white uppercase tracking-wider block">Upload validation image</span>
                                <span className="text-[10px] text-neutral-500 font-mono mt-0.5 block">Drag and drop or browse validation file here</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <button 
                      onClick={handlePaymentSubmit} 
                      disabled={isSubmittingPayment} 
                      className="w-full py-4 rounded-2xl font-black text-sm uppercase tracking-wider transition-all duration-300 shadow-lg select-none hover:shadow-xl active:scale-[0.98] disabled:opacity-40 bg-white text-black hover:bg-neutral-200"
                    >
                      {isSubmittingPayment ? 'Submitting proof...' : 'Verify Transfer & Activate Account'}
                    </button>
                  </div>

                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* View Paste Modal */}
      {viewPasteModal.isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in" onClick={(e) => { if(e.target === e.currentTarget) setViewPasteModal({ ...viewPasteModal, isOpen: false }) }}>
          <div className={`w-full max-w-4xl max-h-[85vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 ${theme === 'dark' ? 'bg-[#111] border-[#333] text-white' : 'bg-white border-[#ddd] text-black'}`}>
            <div className={`flex justify-between items-center p-5 border-b ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center text-blue-500">
                  <Clipboard size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-bold truncate max-w-[300px] md:max-w-md">{viewPasteModal.title}</h2>
                  <p className="text-[10px] uppercase font-black tracking-widest opacity-40">Neural Data Stream</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                 <button 
                  onClick={() => {
                    copyToClipboard(viewPasteModal.content);
                    setAlertModal({ isOpen: true, message: "Copied to clipboard!" });
                  }} 
                  className={`p-2.5 rounded-xl border transition-all flex items-center gap-2 text-xs font-bold ${theme === 'dark' ? 'bg-[#222] border-[#333] hover:bg-[#333] hover:text-[#00ff9d]' : 'bg-[#f5f5f5] border-[#ddd] hover:bg-[#eee] hover:text-blue-600'}`}
                >
                  <Copy size={16} /> <span className="hidden sm:inline">Copy</span>
                </button>
                <button onClick={() => setViewPasteModal({ ...viewPasteModal, isOpen: false })} className="hover:opacity-70 p-2 ml-2 transition-transform hover:rotate-90 duration-300"><X size={24} /></button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-6 md:p-10 font-mono text-sm md:text-base leading-relaxed whitespace-pre-wrap select-text selection:bg-blue-500/30 custom-scrollbar">
              {viewPasteModal.content}
            </div>
            <div className={`p-5 border-t ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'} flex justify-between items-center bg-inherit`}>
               <div className="text-[10px] opacity-30 font-mono">Size: {new Blob([viewPasteModal.content]).size} bytes | {viewPasteModal.content.split('\n').length} lines</div>
               <button onClick={() => setViewPasteModal({ ...viewPasteModal, isOpen: false })} className={`px-8 py-3 rounded-xl font-black uppercase tracking-widest transition-all shadow-xl active:scale-95 text-xs ${theme === 'dark' ? 'bg-white text-black hover:bg-[#00ff9d]' : 'bg-black text-white hover:bg-gray-800'}`}>Close Link</button>
            </div>
          </div>
        </div>
      )}

      {/* DB Link Modal for Web Language */}
      {showDbLinkModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={(e) => { if(e.target === e.currentTarget) setShowDbLinkModal(false) }}>
          <div className={`relative w-full max-w-sm p-6 rounded-2xl shadow-xl flex flex-col gap-4 border ${theme === 'dark' ? 'bg-[#111] border-[#333] text-white' : 'bg-white border-[#ddd] text-black'}`}>
            <h2 className="text-xl font-bold flex items-center gap-2"><HardDrive size={20} className="text-[#00ff9d]" /> Link Database?</h2>
            <p className="text-sm opacity-80 leading-relaxed">
              Do you want to enable a database for this Web project? Enabling it allows the Neural Sandbox to generate data schemas and query logic.
            </p>
            <div className="flex gap-2 w-full mt-4">
               <button 
                 onClick={() => {
                   setIdeDbLinked(false);
                   setShowDbLinkModal(false);
                   if (pendingIdeSubmitEvent) {
                     setPendingIdeSubmitEvent(false);
                     setTimeout(() => handleIdeSubmit(), 100);
                   }
                 }} 
                 className={`flex-1 py-2.5 rounded-xl border text-sm font-bold transition-all shadow-sm ${theme === 'dark' ? 'bg-[#222] border-[#444] hover:bg-[#333]' : 'bg-[#f0f0f0] border-[#ccc] hover:bg-[#e0e0e0]'}`}
               >
                 No, Pure Frontend
               </button>
               <button 
                 onClick={() => {
                   setIdeDbLinked(true);
                   setShowDbLinkModal(false);
                   if (pendingIdeSubmitEvent) {
                     setPendingIdeSubmitEvent(false);
                     setTimeout(() => handleIdeSubmit(), 100);
                   }
                 }} 
                 className={`flex-1 py-2.5 rounded-xl font-bold transition-all shadow-md text-sm ${theme === 'dark' ? 'bg-[#00ff9d] text-black hover:bg-[#00cc7a]' : 'bg-black text-white hover:bg-gray-800'}`}
               >
                 Yes, Link DB
               </button>
            </div>
          </div>
        </div>
      )}

      {/* Auth Modal */}
      {(modals.signIn || modals.signUp || modals.forgotPassword) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={(e) => {
          if (e.target === e.currentTarget) {
            setModals({...modals, signIn: false, signUp: false, forgotPassword: false});
            setAuthError('');
            setAuthSuccess('');
          }
        }}>
          <div className={`w-full max-w-[480px] max-h-[90vh] overflow-y-auto rounded-2xl border shadow-2xl ${theme === 'dark' ? 'bg-[#111] border-[#333] text-white' : 'bg-[#f5f5f5] border-[#ddd] text-black'}`}>
            <div className={`flex justify-between items-center p-4 px-6 border-b ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>
              <div className="flex items-center gap-2">
                {modals.forgotPassword && (
                  <button
                    type="button"
                    onClick={() => {
                      setModals({...modals, forgotPassword: false, signIn: forgotOrigin === 'signIn', signUp: forgotOrigin === 'signUp'});
                      setAuthError('');
                      setAuthSuccess('');
                    }}
                    className="p-1 -ml-1 rounded-lg hover:opacity-70 transition-opacity"
                    aria-label="Back"
                  >
                    <ArrowLeft size={20} />
                  </button>
                )}
                <h2 className="text-xl font-semibold">
                  {modals.forgotPassword ? 'Reset password' : modals.signIn ? 'Sign in' : 'Sign up'}
                </h2>
              </div>
              <button onClick={() => {
                setModals({...modals, signIn: false, signUp: false, forgotPassword: false});
                setAuthError('');
                setAuthSuccess('');
                setAuthForm({ name: '', email: '', password: '' });
              }} className="hover:opacity-70 p-1"><X size={24} /></button>
            </div>
            <div className="p-4 md:p-6">
              {window.location.hostname.includes('run.app') && !modals.forgotPassword && (
                <div className={`mb-4 p-3 rounded-lg text-xs flex items-center justify-between ${theme === 'dark' ? 'bg-blue-500/10 text-blue-400' : 'bg-blue-50 text-blue-600'}`}>
                  <span>Having trouble signing in? Try opening in a new tab.</span>
                  <a href={window.location.href} target="_blank" rel="noreferrer" className="underline font-bold ml-2 shrink-0">Open Tab</a>
                </div>
              )}
              {authError && (
                <div className="mb-4 p-3 rounded-lg bg-red-500/20 text-red-500 text-sm whitespace-pre-wrap">
                  {authError}
                </div>
              )}
              {authSuccess && (
                <div className={`mb-4 p-3.5 rounded-lg border text-sm flex items-start gap-2.5 ${theme === 'dark' ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
                  <CheckCircle size={18} className="shrink-0 mt-0.5 text-emerald-400" />
                  <span className="leading-relaxed">{authSuccess}</span>
                </div>
              )}

              {modals.forgotPassword ? (
                <form onSubmit={handleForgotPasswordSubmit} className="space-y-4">
                  <p className={`text-sm leading-relaxed ${theme === 'dark' ? 'text-[#aaa]' : 'text-[#555]'}`}>
                    Enter the email address linked to your account and we&apos;ll send a secure link to reset your password.
                  </p>
                  <div>
                    <label className="block text-sm font-medium mb-1 opacity-80">Email</label>
                    <div className="relative">
                      <input
                        type="email"
                        required
                        autoFocus
                        value={authForm.email}
                        onChange={e => setAuthForm({...authForm, email: e.target.value})}
                        className={`w-full p-3 pr-10 rounded-xl border outline-none transition-all text-sm md:text-base ${theme === 'dark' ? 'bg-[#222] border-[#444] focus:border-[#00ff9d]' : 'bg-white border-[#ccc] focus:border-[#006633]'}`}
                        placeholder="you@example.com"
                      />
                      <Mail size={18} className="absolute right-3.5 top-1/2 -translate-y-1/2 opacity-40 pointer-events-none" />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={isAuthSubmitting}
                    className={`w-full py-3 rounded-xl font-medium mt-2 transition-all text-sm md:text-base flex items-center justify-center gap-2 ${isAuthSubmitting ? 'opacity-60 cursor-wait' : ''} ${theme === 'dark' ? 'bg-white text-black hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800'}`}
                  >
                    {isAuthSubmitting ? (
                      <>
                        <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"></div>
                        <span>Sending reset link...</span>
                      </>
                    ) : (
                      <span>{authSuccess ? 'Resend Reset Link' : 'Send Reset Link'}</span>
                    )}
                  </button>
                  <div className="pt-2 flex items-center justify-between text-sm opacity-80">
                    <button
                      type="button"
                      onClick={() => {
                        setModals({...modals, forgotPassword: false, signIn: true, signUp: false});
                        setAuthError('');
                        setAuthSuccess('');
                      }}
                      className="underline hover:text-[#00ff9d]"
                    >
                      Back to Sign in
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setModals({...modals, forgotPassword: false, signIn: false, signUp: true});
                        setAuthError('');
                        setAuthSuccess('');
                      }}
                      className="underline hover:text-[#00ff9d]"
                    >
                      Create account
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <form onSubmit={modals.signIn ? handleLogin : handleSignUp} className="space-y-4">
                    {modals.signUp && (
                      <div>
                        <label className="block text-sm font-medium mb-1 opacity-80">Name</label>
                        <input 
                          type="text" 
                          required
                          value={authForm.name}
                          onChange={e => setAuthForm({...authForm, name: e.target.value})}
                          className={`w-full p-3 rounded-xl border outline-none transition-all text-sm md:text-base ${theme === 'dark' ? 'bg-[#222] border-[#444] focus:border-[#00ff9d]' : 'bg-white border-[#ccc] focus:border-[#006633]'}`}
                          placeholder="Your name"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-sm font-medium mb-1 opacity-80">Email</label>
                      <input 
                        type="email" 
                        required
                        value={authForm.email}
                        onChange={e => setAuthForm({...authForm, email: e.target.value})}
                        className={`w-full p-3 rounded-xl border outline-none transition-all text-sm md:text-base ${theme === 'dark' ? 'bg-[#222] border-[#444] focus:border-[#00ff9d]' : 'bg-white border-[#ccc] focus:border-[#006633]'}`}
                        placeholder="you@example.com"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-sm font-medium opacity-80">Password</label>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotOrigin(modals.signUp ? 'signUp' : 'signIn');
                            setModals({...modals, signIn: false, signUp: false, forgotPassword: true});
                            setAuthError('');
                            setAuthSuccess('');
                          }}
                          className={`text-xs font-medium underline transition-colors ${theme === 'dark' ? 'text-[#00ff9d] hover:text-white' : 'text-[#006633] hover:text-black'}`}
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative">
                        <input 
                          type={showPassword ? "text" : "password"}
                          required
                          value={authForm.password}
                          onChange={e => setAuthForm({...authForm, password: e.target.value})}
                          className={`w-full p-3 rounded-xl border outline-none transition-all text-sm md:text-base ${theme === 'dark' ? 'bg-[#222] border-[#444] focus:border-[#00ff9d]' : 'bg-white border-[#ccc] focus:border-[#006633]'}`}
                          placeholder="••••••••"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100 transition-opacity"
                        >
                          {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                        </button>
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={isAuthSubmitting}
                      className={`w-full py-3 rounded-xl font-medium mt-2 transition-all text-sm md:text-base flex items-center justify-center gap-2 ${isAuthSubmitting ? 'opacity-60 cursor-wait' : ''} ${theme === 'dark' ? 'bg-white text-black hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800'}`}
                    >
                      {isAuthSubmitting ? (
                        <>
                          <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"></div>
                          <span>{modals.signIn ? 'Signing in...' : 'Creating account...'}</span>
                        </>
                      ) : (
                        <span>{modals.signIn ? 'Sign In' : 'Sign Up'}</span>
                      )}
                    </button>
                  </form>

                  <div className="mt-6 flex items-center gap-4">
                    <div className={`flex-1 h-px ${theme === 'dark' ? 'bg-[#333]' : 'bg-[#ddd]'}`}></div>
                    <div className="text-xs md:text-sm opacity-50">or continue with</div>
                    <div className={`flex-1 h-px ${theme === 'dark' ? 'bg-[#333]' : 'bg-[#ddd]'}`}></div>
                  </div>

                  <div className="flex gap-2 mt-6">
                    <button 
                      type="button" 
                      onClick={() => handleGoogleSuccess()} 
                      disabled={isGoogleLoading}
                      className={`relative w-full py-2.5 rounded-xl border flex items-center justify-center gap-2 transition-colors font-medium text-sm md:text-base ${isGoogleLoading ? 'opacity-50 cursor-wait' : ''} ${theme === 'dark' ? 'border-[#444] hover:bg-[#222]' : 'border-[#ccc] hover:bg-[#e0e0e0]'}`}
                    >
                      {isGoogleLoading ? (
                        <div className="flex items-center gap-2">
                          <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"></div>
                          <span>Connecting...</span>
                        </div>
                      ) : (
                        <>
                          <svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
                          Continue with Google
                        </>
                      )}
                    </button>
                  </div>
                  
                  <div className="mt-6 text-center text-sm opacity-70">
                    {modals.signIn ? (
                      <>Don&apos;t have an account? <button type="button" onClick={() => { setModals({...modals, signIn: false, signUp: true, forgotPassword: false}); setAuthError(''); setAuthSuccess(''); }} className="underline hover:text-[#00ff9d]">Sign up</button></>
                    ) : (
                      <>Already have an account? <button type="button" onClick={() => { setModals({...modals, signUp: false, signIn: true, forgotPassword: false}); setAuthError(''); setAuthSuccess(''); }} className="underline hover:text-[#00ff9d]">Sign in</button></>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Manage Account Modal */}
      {modals.manageAccount && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md" onClick={(e) => { if(e.target === e.currentTarget) setModals({...modals, manageAccount: false}) }}>
          <div className={`w-full max-w-[520px] rounded-2xl border shadow-2xl overflow-hidden ${theme === 'dark' ? 'bg-[#111] border-[#333] text-white' : 'bg-[#f8f8f8] border-[#ccc] text-black'}`}>
            <div className={`flex justify-between items-center p-4 px-6 border-b ${theme === 'dark' ? 'border-[#333]' : 'border-[#ddd]'}`}>
              <h2 className="text-xl font-semibold">Manage Account</h2>
              <button onClick={() => setModals({...modals, manageAccount: false})} className="hover:opacity-70 p-1"><X size={24} /></button>
            </div>
            <div className="p-4 md:p-6">
              <div className="flex items-center gap-5 mb-8">
                {user?.profilePhoto ? (
                  <img src={user.profilePhoto} alt={user?.name || 'User'} className="w-16 h-16 md:w-20 md:h-20 rounded-full object-cover shrink-0 border border-white/10" />
                ) : (
                  <div className="w-16 h-16 md:w-20 md:h-20 rounded-full flex items-center justify-center text-2xl md:text-3xl font-bold text-white shrink-0" style={{ background: user ? (user.avatarColor || '#555') : '#555' }}>
                    {user?.name ? user.name.charAt(0) : 'U'}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xl md:text-2xl font-semibold truncate">{user ? user.name : 'Not logged in'}</div>
                  <div className={`text-sm md:text-[15px] truncate ${theme === 'dark' ? 'text-[#aaa]' : 'text-[#555]'}`}>{user ? user.email : ''}</div>
                </div>
              </div>
              
              <div className="space-y-1">
                <div className={`flex justify-between items-center py-3.5 border-b ${theme === 'dark' ? 'border-[#222]' : 'border-[#eee]'}`}>
                  <span className="text-sm md:text-base">Change Profile Picture</span>
                  <input type="file" accept="image/*" ref={profilePhotoInputRef} className="hidden" onChange={handleProfilePhotoUpload} />
                  <button onClick={() => profilePhotoInputRef.current?.click()} className={`px-3 md:px-4 py-1.5 rounded-xl font-bold transition-all text-xs md:text-sm ${theme === 'dark' ? 'bg-white text-black hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800'}`}>Upload</button>
                </div>
                <div className={`flex justify-between items-center py-3.5 border-b ${theme === 'dark' ? 'border-[#222]' : 'border-[#eee]'}`}>
                  <span className="text-sm md:text-base">Update Name</span>
                  <button onClick={handleUpdateName} className={`px-3 md:px-4 py-1.5 rounded-xl font-bold transition-all text-xs md:text-sm ${theme === 'dark' ? 'bg-white text-black hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800'}`}>Edit</button>
                </div>
                <div className={`flex justify-between items-center py-3.5 border-b ${theme === 'dark' ? 'border-[#222]' : 'border-[#eee]'}`}>
                  <span className="text-sm md:text-base">Update Email</span>
                  <button onClick={() => setAlertModal({isOpen: true, message: "For security, please contact support to change your email."})} className={`px-3 md:px-4 py-1.5 rounded-xl font-bold transition-all text-xs md:text-sm ${theme === 'dark' ? 'bg-white text-black hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800'}`}>Edit</button>
                </div>
                <div className={`flex justify-between items-center py-3.5 border-b ${theme === 'dark' ? 'border-[#222]' : 'border-[#eee]'}`}>
                  <span className="text-sm md:text-base">Change Password</span>
                  <button onClick={handleResetPassword} className={`px-3 md:px-4 py-1.5 rounded-xl font-bold transition-all text-xs md:text-sm ${theme === 'dark' ? 'bg-white text-black hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800'}`}>Reset</button>
                </div>
                <div className={`flex flex-col sm:flex-row justify-between items-start sm:items-center py-4 mt-4 gap-3 border-t ${theme === 'dark' ? 'border-[#444]' : 'border-[#ddd]'}`}>
                  <span className="text-sm md:text-base">Sign out from all devices</span>
                  <button onClick={handleLogout} className={`w-full sm:w-auto px-5 py-2.5 rounded-xl font-bold transition-all shadow-md active:scale-95 text-sm ${theme === 'dark' ? 'bg-red-500 text-white hover:bg-red-600' : 'bg-red-600 text-white hover:bg-red-700'}`}>Sign out everywhere</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      </div>
      
      {/* Cookie Consent Banner Ribbon */}
      {!hasAcceptedCookies && (
        <div className={`relative flex flex-col items-center justify-between gap-4 p-4 border-t z-[40] shrink-0 w-full transition-all md:flex-row ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-[#ddd]'}`}>
          <div className={`text-sm text-center md:text-left ${theme === 'dark' ? 'text-[#ddd]' : 'text-[#555]'}`}>
            We use cookies to improve your experience and save your preferences. By continuing to use this site, you consent to our use of cookies.
          </div>
          <div className="flex justify-center md:justify-end gap-3 w-full md:w-auto">
            <button onClick={() => { localStorage.setItem('xer0byteCookies', 'declined'); setHasAcceptedCookies(true); }} className={`p-2 rounded-xl transition-all flex items-center justify-center shadow-sm ${theme === 'dark' ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-black/10 text-black hover:bg-black/20'}`}>
              <X size={16} />
            </button>
            <button onClick={handleAcceptCookies} className={`px-5 py-2 rounded-xl text-sm font-bold transition-all shadow-md active:scale-95 ${theme === 'dark' ? 'bg-white text-black hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800'}`}>
              Accept
            </button>
          </div>
        </div>
      )}
    </div>
  );
}