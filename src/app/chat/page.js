"use client";

import { io } from "socket.io-client";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function ChatPage() {
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [chats, setChats] = useState([]);
  const [activeChat, setActiveChat] = useState(null);
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState([]);
  const [socket, setSocket] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

 const API_URL = "https://ai-chatbot-backend-yzls.onrender.com/api";

  // Socket.io Connection
  useEffect(() => {
    const token = localStorage.getItem("token");

    if (!token) return;
const newSocket = io("https://ai-chatbot-backend-yzls.onrender.com", {
  auth: { token },
  transports: ["websocket"],
});

    newSocket.on("connect", () => {
      console.log("Socket connected:", newSocket.id);
    });

    newSocket.on("connect_error", (error) => {
      console.error("Socket connection error:", error.message);
    });

    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
    };
  }, []);

  // Join selected chat room
  useEffect(() => {
    if (!socket || !activeChat) return;

    socket.emit("join-chat", activeChat, (response) => {
      if (response.success) {
        console.log("Joined chat room:", activeChat);
      } else {
        console.error("Join chat error:", response.message);
      }
    });

    return () => {
      socket.emit("leave-chat", activeChat);
    };
  }, [socket, activeChat]);

  // Listen for new messages
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (data) => {
      if (data.chatId !== activeChat) return;
      setMessages(data.messages);
    };

    socket.on("new-message", handleNewMessage);

    return () => {
      socket.off("new-message", handleNewMessage);
    };
  }, [socket, activeChat]);

  // Listen for deleted chats
  useEffect(() => {
    if (!socket) return;

    const handleChatDeleted = (data) => {
      setChats((prevChats) =>
        prevChats.filter((chat) => chat._id !== data.chatId)
      );

      if (activeChat === data.chatId) {
        setActiveChat(null);
        setMessages([]);
      }
    };

    socket.on("chat-deleted", handleChatDeleted);

    return () => {
      socket.off("chat-deleted", handleChatDeleted);
    };
  }, [socket, activeChat]);

  // Copy Message
  const copyMessage = async (content) => {
    try {
      await navigator.clipboard.writeText(content);
      alert("Message copied successfully!");
    } catch (error) {
      alert("Unable to copy message.");
    }
  };

  // Authentication and Initial Data
  useEffect(() => {
    const token = localStorage.getItem("token");
    const savedUser = localStorage.getItem("user");

    if (!token) {
      router.push("/");
      return;
    }

    if (savedUser) {
      setUser(JSON.parse(savedUser));
    }

    fetchChats(token);
  }, []);

  // Fetch Chats
  const fetchChats = async (token) => {
    try {
      const response = await fetch(`${API_URL}/chats`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (response.ok) {
        setChats(data.chats || []);
      }
    } catch (error) {
      console.error("Fetch chats error:", error);
    }
  };

  // Create New Chat
  const createNewChat = async () => {
    try {
      const token = localStorage.getItem("token");

      const response = await fetch(`${API_URL}/chats`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });

      const data = await response.json();

      if (!response.ok) {
        alert(data.message || "Could not create chat");
        return;
      }

      const newChat = data.chat;

      setChats((previous) => [newChat, ...previous]);
      setActiveChat(newChat._id);
      setMessages(newChat.messages || []);
      setSidebarOpen(false);
    } catch (error) {
      alert("Could not create a new chat");
    }
  };

  // Open Existing Chat
  const openChat = async (chatId) => {
    try {
      const token = localStorage.getItem("token");

      const response = await fetch(`${API_URL}/chats/${chatId}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (!response.ok) {
        alert(data.message || "Could not open chat");
        return;
      }

      setActiveChat(chatId);
      setMessages(data.chat.messages || []);
      setSidebarOpen(false);
    } catch (error) {
      alert("Could not open chat");
    }
  };

  // Send Message
  const sendMessage = async (e) => {
    e.preventDefault();

    if (!message.trim() || loading) return;

    let chatId = activeChat;

    if (!chatId) {
      const token = localStorage.getItem("token");

      const response = await fetch(`${API_URL}/chats`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });

      const data = await response.json();

      if (!response.ok) {
        alert(data.message || "Could not create chat");
        return;
      }

      chatId = data.chat._id;
      setActiveChat(chatId);
    }

    const currentMessage = message.trim();

    setMessage("");

    setMessages((previous) => [
      ...previous,
      { role: "user", content: currentMessage },
    ]);

    try {
      setLoading(true);

      const token = localStorage.getItem("token");

      const response = await fetch(
        `${API_URL}/chats/${chatId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ message: currentMessage }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Message could not be sent");
      }

      setMessages(data.chat.messages || []);
      fetchChats(token);
    } catch (error) {
      alert(error.message || "Something went wrong");

      setMessages((previous) =>
        previous.filter(
          (item, index) =>
            !(index === previous.length - 1 && item.role === "user")
        )
      );
    } finally {
      setLoading(false);
    }
  };

  // Regenerate AI Response
  const regenerateResponse = async () => {
    if (loading || !activeChat || messages.length < 2) return;

    const lastAssistantIndex = messages.length - 1;

    if (messages[lastAssistantIndex].role !== "assistant") return;

    const previousMessages = messages.slice(0, -1);

    const lastUserMessage = [...previousMessages]
      .reverse()
      .find((item) => item.role === "user");

    if (!lastUserMessage) return;

    try {
      setLoading(true);
      setMessages(previousMessages);

      const token = localStorage.getItem("token");

      const response = await fetch(
        `${API_URL}/chats/${activeChat}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: lastUserMessage.content,
            regenerate: true,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not regenerate response");
      }

      setMessages(data.chat.messages || []);
      fetchChats(token);
    } catch (error) {
      alert(error.message || "Something went wrong");
      await openChat(activeChat);
    } finally {
      setLoading(false);
    }
  };

  // Delete Chat
  const deleteChat = async (chatId) => {
    if (!confirm("Are you sure you want to delete this chat?")) return;

    try {
      const token = localStorage.getItem("token");

      const response = await fetch(`${API_URL}/chats/${chatId}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (!response.ok) {
        alert(data.message || "Could not delete chat");
        return;
      }

      setChats((previous) =>
        previous.filter((chat) => chat._id !== chatId)
      );

      if (activeChat === chatId) {
        setActiveChat(null);
        setMessages([]);
      }
    } catch (error) {
      alert("Could not delete chat");
    }
  };

  // Logout
  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    router.push("/");
  };

  return (
    <main className="flex h-screen overflow-hidden bg-slate-950 text-white">

      {sidebarOpen && (
        <button
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-20 bg-black/60 md:hidden"
          aria-label="Close sidebar"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-72 flex-col border-r border-slate-800 bg-slate-900 p-4 transition-transform duration-300 md:static md:z-auto md:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-xl">
            🤖
          </div>

          <h1 className="text-xl font-bold">AI Chatbot</h1>
        </div>

        <button
          onClick={createNewChat}
          className="mb-6 w-full rounded-xl bg-blue-600 px-4 py-3 font-semibold transition hover:bg-blue-700"
        >
          + New Chat
        </button>

        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Chat History
        </h2>

        <div className="flex-1 space-y-2 overflow-y-auto">
          {chats.map((chat) => (
            <div
              key={chat._id}
              className={`flex items-center gap-2 rounded-lg p-2 ${
                activeChat === chat._id
                  ? "bg-slate-700"
                  : "hover:bg-slate-800"
              }`}
            >
              <button
                onClick={() => openChat(chat._id)}
                className="min-w-0 flex-1 truncate text-left text-sm"
              >
                {chat.title || "New Chat"}
              </button>

              <button
                onClick={() => deleteChat(chat._id)}
                className="rounded px-2 py-1 text-xs text-red-400 hover:bg-slate-700"
                title="Delete chat"
              >
                ✕
              </button>
            </div>
          ))}

          {chats.length === 0 && (
            <p className="text-sm text-slate-500">No chats yet.</p>
          )}
        </div>

        <div className="border-t border-slate-800 pt-4">
          <p className="mb-3 truncate text-sm text-slate-300">
            {user?.name || "User"}
          </p>

          <button
            onClick={logout}
            className="w-full rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
          >
            Logout
          </button>
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">

        <header className="flex items-center gap-4 border-b border-slate-800 px-4 py-4 sm:px-6">
          <button
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg border border-slate-700 px-3 py-2 text-xl text-white hover:bg-slate-800 md:hidden"
            aria-label="Open sidebar"
          >
            ☰
          </button>

          <div>
            <h2 className="font-semibold">AI Assistant</h2>
            <p className="text-xs text-slate-400">
              Your personal AI chatbot
            </p>
          </div>
        </header>

        <div className="flex flex-1 flex-col overflow-y-auto px-4 py-6 sm:px-8">
          {messages.length === 0 ? (
            <div className="m-auto max-w-xl text-center">
              <div className="mb-5 text-6xl">🤖</div>

              <h2 className="mb-3 text-3xl font-bold">
                Hello{user?.name ? `, ${user.name}` : ""}!
              </h2>

              <p className="text-slate-400">
                How can I help you today?
              </p>

              <p className="mt-2 text-sm text-slate-500">
                Ask me anything and let&apos;s start a conversation.
              </p>
            </div>
          ) : (
            <div className="mx-auto w-full max-w-3xl space-y-6">
              {messages.map((item, index) => (
                <div
                  key={index}
                  className={`flex ${
                    item.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-5 py-3 leading-7 ${
                      item.role === "user"
                        ? "bg-blue-600 text-white"
                        : "border border-slate-800 bg-slate-900 text-slate-200"
                    }`}
                  >
                    <div className="prose prose-invert max-w-none prose-pre:overflow-x-auto prose-pre:rounded-xl prose-pre:bg-slate-950 prose-code:text-blue-300 prose-a:text-blue-400 prose-table:block prose-table:overflow-x-auto">
                      <div className="group">
                        <div className="mb-2 flex justify-end gap-2">
                          <button
                            onClick={() => copyMessage(item.content)}
                            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-400 transition hover:border-blue-500 hover:text-blue-400"
                          >
                            📋 Copy
                          </button>

                          {item.role === "assistant" && (
                            <button
                              onClick={regenerateResponse}
                              disabled={loading}
                              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-400 transition hover:border-purple-500 hover:text-purple-400 disabled:opacity-50"
                            >
                              🔄 Regenerate
                            </button>
                          )}
                        </div>

                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {item.content}
                        </ReactMarkdown>
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              {loading && (
                <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900 px-5 py-4">
                  <div className="flex items-center gap-1">
                    <span className="h-2 w-2 animate-bounce rounded-full bg-blue-400"></span>
                    <span className="h-2 w-2 animate-bounce rounded-full bg-blue-400 [animation-delay:150ms]"></span>
                    <span className="h-2 w-2 animate-bounce rounded-full bg-blue-400 [animation-delay:300ms]"></span>
                  </div>

                  <span className="text-sm text-slate-400">
                    AI is thinking...
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="border-t border-slate-800 p-4 sm:p-6">
          <form
            onSubmit={sendMessage}
            className="mx-auto flex max-w-3xl items-center gap-3"
          >
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Message your AI assistant..."
              disabled={loading}
              className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-5 py-4 text-white outline-none focus:border-blue-500 disabled:opacity-60"
            />

            <button
              type="submit"
              disabled={loading || !message.trim()}
              className="rounded-xl bg-blue-600 px-6 py-4 font-semibold hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Send
            </button>
          </form>

          <p className="mt-3 text-center text-xs text-slate-500">
            AI can make mistakes. Please verify important information.
          </p>
        </div>
      </section>
    </main>
  );
};