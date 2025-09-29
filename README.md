# Group Chat Application

A real-time group chat application with anonymous messaging capabilities built with Node.js, Express, Socket.IO, and MySQL.

## Features

- Real-time messaging using WebSockets
- User authentication (register/login)
- Send messages as yourself or anonymously
- Responsive design that works on desktop and mobile
- Message timestamps
- Online user count
- Clean and modern UI

## Prerequisites

- Node.js (v14 or higher)
- MySQL (v5.7 or higher)
- npm (comes with Node.js)

## Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/yourusername/group-chat-app.git
   cd group-chat-app
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Set up the database:
   - Create a new MySQL database named `group_chat_app` (or any name you prefer)
   - Update the `.env` file with your database credentials

4. Configure environment variables:
   - Copy `.env.example` to `.env`
   - Update the values in `.env` with your configuration

## Database Setup

1. Make sure MySQL is running
2. Create a new database:
   ```sql
   CREATE DATABASE group_chat_app;
   ```
3. The application will automatically create the necessary tables when it starts

## Running the Application

1. Start the development server:

   ```bash
   npm run dev
   ```

   This will start the server with nodemon for automatic reloading.

2. Open your browser and navigate to:
   ```
   http://localhost:3000
   ```

## Production Deployment

1. Set `NODE_ENV=production` in your `.env` file
2. Build the frontend assets (if applicable)
3. Use a process manager like PM2 to run the application:
   ```bash
   npm install -g pm2
   pm2 start server.js --name "group-chat-app"
   ```
4. Set up a reverse proxy (Nginx/Apache) for better performance and security

## Environment Variables

| Variable    | Default Value  | Description                          |
| ----------- | -------------- | ------------------------------------ |
| PORT        | 3000           | Port the server will listen on       |
| NODE_ENV    | development    | Environment (development/production) |
| DB_HOST     | localhost      | MySQL database host                  |
| DB_USER     | root           | MySQL username                       |
| DB_PASSWORD |                | MySQL password                       |
| DB_NAME     | group_chat_app | MySQL database name                  |
| JWT_SECRET  |                | Secret key for JWT tokens            |

## Project Structure

```
group-chat-app/
├── public/                 # Static files
│   ├── css/
│   │   └── style.css      # Main styles
│   ├── js/
│   │   └── script.js      # Frontend JavaScript
│   └── index.html         # Main HTML file
├── server.js              # Main server file
├── package.json           # Dependencies and scripts
└── .env                   # Environment variables
```

## API Endpoints

### Authentication

- `POST /api/register` - Register a new user
- `POST /api/login` - Login user

### Messages

- `GET /api/messages` - Get recent messages
- WebSocket: `sendMessage` - Send a new message
- WebSocket: `newMessage` - Receive new messages

## Security Considerations

- Always use HTTPS in production
- Store passwords securely using bcrypt
- Use environment variables for sensitive data
- Implement rate limiting for API endpoints
- Sanitize user input to prevent XSS
- Use CSRF protection for forms

## Contributing

1. Fork the repository
2. Create a new branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Acknowledgments

- Built with Node.js, Express, Socket.IO, and MySQL
- Uses Font Awesome for icons
- Inspired by modern chat applications like WhatsApp and Telegram
