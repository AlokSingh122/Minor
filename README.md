# Minor Vehicle Sharing System

This repository contains the backend and frontend for a vehicle sharing application.

## Structure

- `backend/` - Node.js/Express API server
- `frontend/` - Static frontend application

## Setup

1. Copy `.env.example` or create a `.env` file in `backend/`.
2. Install backend dependencies:
   ```bash
   cd backend
   npm install
   ```
3. Start the backend server:
   ```bash
   npm start
   ```

## Notes

- Do not commit `.env` files containing secrets.
- The project uses `.gitignore` to exclude environment files and `node_modules`.
