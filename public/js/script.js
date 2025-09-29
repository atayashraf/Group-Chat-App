// DOM Elements
const authContainer = document.getElementById('auth-container');
const chatContainer = document.getElementById('chat-container');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const messageInput = document.getElementById('message-input');
const sendButton = document.getElementById('send-btn');
const messagesContainer = document.getElementById('messages');
const incognitoToggleBtn = document.getElementById('incognito-toggle');
const logoutButton = document.getElementById('logout-btn');
const currentUsername = document.getElementById('current-username');
const currentUserAvatar = document.getElementById('current-user-avatar');
const onlineCount = document.getElementById('online-count');

// State
let currentUser = null;
let socket = null;
let isAnonymous = false;

// Initialize the application
document.addEventListener('DOMContentLoaded', () => {
  // Check if user is already logged in
  const token = localStorage.getItem('token');
  if (token) {
    // Validate token and fetch user data
    fetch('/api/validate-token', {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    })
      .then((response) => response.json())
      .then((data) => {
        if (data.valid) {
          currentUser = data.user;
          initializeChat();
        } else {
          localStorage.removeItem('token');
          showAuth();
        }
      })
      .catch(() => {
        localStorage.removeItem('token');
        showAuth();
      });
  } else {
    showAuth();
  }

  // Event Listeners
  loginForm?.addEventListener('submit', handleLogin);
  registerForm?.addEventListener('submit', handleRegister);
  sendButton?.addEventListener('click', sendMessage);
  messageInput?.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      sendMessage();
    }
  });
  incognitoToggleBtn?.addEventListener('click', () => {
    isAnonymous = !isAnonymous;
    handleAnonymousStateChange();
  });
  logoutButton?.addEventListener('click', handleLogout);
});

// Show authentication forms
function showAuth() {
  authContainer.style.display = 'flex';
  chatContainer.style.display = 'none';
  document.body.style.backgroundColor = '#f9f9f9';
}

// Initialize chat after successful login
function initializeChat() {
  authContainer.style.display = 'none';
  chatContainer.style.display = 'flex';
  document.body.style.backgroundColor = '#fff';

  // Set up user info in UI
  // (Username display removed per updated design)
  if (currentUser.profile_image) {
    currentUserAvatar.src = currentUser.profile_image;
  } else {
    currentUserAvatar.style.display = 'none';
  }

  // Initialize Socket.IO connection
  socket = io();

  // Join the group chat
  socket.emit('join', currentUser.id);

  // Set up socket event listeners
  setupSocketListeners();

  // Load previous messages
  loadMessages();

  // Initialize anonymous indicator state
  handleAnonymousStateChange(false);
}

// Set up Socket.IO event listeners
function setupSocketListeners() {
  socket.on('connect', () => {
    console.log('Connected to WebSocket server');
  });

  socket.on('userCount', (count) => {
    onlineCount.textContent = count;
  });

  socket.on('newMessage', (message) => {
    appendMessage(message);
  });

  socket.on('disconnect', () => {
    console.log('Disconnected from WebSocket server');
  });
}

// Handle login form submission
async function handleLogin(e) {
  e.preventDefault();

  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;

  if (!username || !password) return;

  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username, password }),
    });

    const data = await response.json();

    if (response.ok) {
      // Store the token and user data
      localStorage.setItem('token', data.token);
      currentUser = data.user;
      initializeChat();
    } else {
      alert(data.error || 'Login failed');
    }
  } catch (error) {
    console.error('Login error:', error);
    alert('An error occurred during login');
  }
}

// Handle registration form submission
async function handleRegister(e) {
  e.preventDefault();

  const username = document.getElementById('register-username').value.trim();
  const password = document.getElementById('register-password').value;
  const confirmPassword = document.getElementById('confirm-password').value;
  const profileImage = document.getElementById('profile-image').value.trim() || null;

  if (password !== confirmPassword) {
    alert('Passwords do not match');
    return;
  }

  try {
    const response = await fetch('/api/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username, password, profileImage }),
    });

    const data = await response.json();

    if (response.ok) {
      // Switch to login tab and clear form
      switchTab('login');
      document.getElementById('login-username').value = username;
      document.getElementById('register-username').value = '';
      document.getElementById('register-password').value = '';
      document.getElementById('confirm-password').value = '';
      document.getElementById('profile-image').value = '';

      alert('Registration successful! Please log in.');
    } else {
      alert(data.error || 'Registration failed');
    }
  } catch (error) {
    console.error('Registration error:', error);
    alert('An error occurred during registration');
  }
}

// Load previous messages
async function loadMessages() {
  try {
    const response = await fetch('/api/messages');
    const messages = await response.json();

    // Clear existing messages
    messagesContainer.innerHTML = '';

    // Add date separator
    const dateSeparator = document.createElement('div');
    dateSeparator.className = 'date-separator';
    dateSeparator.textContent = new Date().toLocaleDateString('en-US', { 
      month: 'numeric', 
      day: 'numeric', 
      year: 'numeric' 
    });
    messagesContainer.appendChild(dateSeparator);

    // Append each message
    messages.forEach((message) => {
      appendMessage(message);
    });

    // Scroll to bottom
    scrollToBottom();
  } catch (error) {
    console.error('Error loading messages:', error);
  }
}

// Send a new message
function sendMessage() {
  const messageText = messageInput.value.trim();

  if (!messageText || !currentUser) return;

  // Emit the message through WebSocket
  socket.emit('sendMessage', {
    userId: currentUser.id,
    message: messageText,
    isAnonymous: isAnonymous,
  });

  // Clear the input
  messageInput.value = '';

  // Focus the input for the next message
  messageInput.focus();
}

// Append a new message to the chat
function appendMessage(message) {
  const isCurrentUser = message.user_id === currentUser?.id;
  const messageElement = document.createElement('div');
  messageElement.className = `message ${isCurrentUser ? 'message-outgoing' : 'message-incoming'}`;

  // Format the timestamp
  const timestamp = new Date(message.created_at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  // Create message HTML
  const avatarUrl = (isCurrentUser ? currentUser?.profile_image : message.profile_image) || 'https://via.placeholder.com/32';
  const safeUsername = (isCurrentUser ? currentUser?.username : message.username) || 'User';

  messageElement.innerHTML = `
    ${!isCurrentUser ? `<img src="${avatarUrl}" alt="${safeUsername}" class="message-avatar" onerror="this.src='https://via.placeholder.com/32'">` : ''}
    <div class="message-content">
      ${!isCurrentUser ? `<div class="message-sender">${safeUsername}</div>` : ''}
      <div class="message-bubble">
        <div class="bubble-text">${escapeHtml(message.message_text)}</div>
        <div class="message-time">${timestamp}</div>
      </div>
    </div>
    ${isCurrentUser ? `<img src="${avatarUrl}" alt="${safeUsername}" class="message-avatar" onerror="this.src='https://via.placeholder.com/32'">` : ''}
  `;

  messagesContainer.appendChild(messageElement);
  scrollToBottom();
}

// Scroll to the bottom of the messages container
function scrollToBottom() {
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

function handleAnonymousStateChange(scroll=true) {
  if (!incognitoToggleBtn) return;
  incognitoToggleBtn.setAttribute('aria-pressed', isAnonymous ? 'true' : 'false');
  incognitoToggleBtn.classList.toggle('active', isAnonymous);
  // Remove any existing inline notice
  const existing = document.querySelector('.inline-anon-notice');
  if (existing) existing.remove();
  if (isAnonymous) {
    const notice = document.createElement('div');
    notice.className = 'inline-anon-notice';
    notice.innerHTML = `<span class="inline-anon-text">Now you're appearing as Anonymous!</span>`;
    messagesContainer.appendChild(notice);
    if (scroll) scrollToBottom();
  }
}

// Basic HTML escaping to avoid injection into bubble
function escapeHtml(str = '') {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Switch between login and register tabs
function switchTab(tabName) {
  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  const loginTab = document.querySelector('.tab-btn:nth-child(1)');
  const registerTab = document.querySelector('.tab-btn:nth-child(2)');

  if (tabName === 'login') {
    loginForm.style.display = 'block';
    registerForm.style.display = 'none';
    loginTab.classList.add('active');
    registerTab.classList.remove('active');
  } else {
    loginForm.style.display = 'none';
    registerForm.style.display = 'block';
    loginTab.classList.remove('active');
    registerTab.classList.add('active');
  }
}

// Handle user logout
function handleLogout() {
  // Clear the token and reload the page
  localStorage.removeItem('token');
  location.reload();
}

// Add a simple notification function
function showNotification(message, type = 'info') {
  const notification = document.createElement('div');
  notification.className = `notification ${type}`;
  notification.textContent = message;

  document.body.appendChild(notification);

  // Remove notification after 3 seconds
  setTimeout(() => {
    notification.remove();
  }, 3000);
}

// Add some basic error handling for image loading errors
document.addEventListener(
  'error',
  function (e) {
    if (e.target.tagName.toLowerCase() === 'img') {
      e.target.src = 'https://via.placeholder.com/32';
    }
  },
  true
);
