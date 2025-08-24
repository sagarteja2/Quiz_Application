const express = require('express');
const axios = require('axios');
const auth = require('../middleware/auth');
const QuizHistory = require('../models/QuizHistory');
const router = express.Router();

// @route   POST /api/quiz/generate
// @desc    Generate quiz questions using AI
// @access  Private
router.post('/generate', auth, async (req, res) => {
  try {
    const { topic, difficulty = 'medium' } = req.body;

    if (!topic) {
      return res.status(400).json({
        success: false,
        message: 'Topic is required'
      });
    }

    const prompt = `Generate 10 multiple choice questions about "${topic}" with ${difficulty} difficulty level.

    Format your response as a valid JSON array where each question object has exactly these properties:
    - question: the question text (string)
    - options: array of exactly 4 possible answers (array of strings)
    - correctAnswer: the correct answer that must match one of the options exactly (string)

    Make sure:
    1. Questions are educational and appropriate
    2. Each question has exactly 4 options
    3. The correctAnswer matches one of the options exactly
    4. Return only the JSON array, no other text
    
    Example format:
    [
      {
        "question": "What is the capital of France?",
        "options": ["London", "Berlin", "Paris", "Madrid"],
        "correctAnswer": "Paris"
      }
    ]`;

    const response = await axios.post('https://api.openai.com/v1/chat/completions', {
      model: 'gpt-3.5-turbo',
      messages: [
        {
          role: 'system',
          content: 'You are a helpful educational assistant that creates quiz questions. Always respond with valid JSON only.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.7,
      max_tokens: 2000
    }, {
      headers: {
        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      timeout: 25000 // 25 seconds timeout
    });

    let questions;
    try {
      const content = response.data.choices[0].message.content;
      questions = JSON.parse(content);
      
      // Validate questions format
      if (!Array.isArray(questions) || questions.length !== 10) {
        throw new Error('Invalid questions format');
      }
      
      // Validate each question
      questions.forEach((q, index) => {
        if (!q.question || !q.options || !q.correctAnswer) {
          throw new Error(`Question ${index + 1} is missing required properties`);
        }
        
        if (!Array.isArray(q.options) || q.options.length !== 4) {
          throw new Error(`Question ${index + 1} must have exactly 4 options`);
        }
        
        if (!q.options.includes(q.correctAnswer)) {
          throw new Error(`Question ${index + 1} correctAnswer doesn't match any option`);
        }
      });
      
    } catch (parseError) {
      console.error('Error parsing AI response:', parseError);
      return res.status(500).json({
        success: false,
        message: 'Failed to generate valid questions. Please try again.'
      });
    }

    res.json({
      success: true,
      message: 'Questions generated successfully',
      questions,
      topic
    });

  } catch (error) {
    console.error('Quiz generation error:', error);
    
    // Handle specific error types with appropriate status codes and messages
    if (error.response?.status === 401) {
      return res.status(500).json({
        success: false,
        message: 'AI service authentication failed'
      });
    }
    
    if (error.response?.status === 429) {
      return res.status(429).json({
        success: false,
        message: 'Rate limit exceeded. Please try again later.',
        error: 'RATE_LIMIT_EXCEEDED'
      });
    }

    if (error.response?.status === 503 || error.response?.status === 502) {
      return res.status(503).json({
        success: false,
        message: 'AI service is temporarily unavailable. Please try again later.',
        error: 'SERVICE_UNAVAILABLE'
      });
    }

    if (error.code === 'ECONNABORTED' || error.code === 'TIMEOUT') {
      return res.status(504).json({
        success: false,
        message: 'Request timeout. The AI service is taking too long to respond.',
        error: 'TIMEOUT'
      });
    }

    if (error.response?.status >= 500) {
      return res.status(503).json({
        success: false,
        message: 'AI service is experiencing issues. Please try again later.',
        error: 'SERVER_ERROR'
      });
    }

    // For unexpected errors
    res.status(500).json({
      success: false,
      message: 'Failed to generate questions. Please try again.',
      error: 'UNKNOWN_ERROR'
    });
  }
});

// @route   POST /api/quiz/submit
// @desc    Submit quiz answers and save results
// @access  Private
router.post('/submit', auth, async (req, res) => {
  try {
    const { topic, questions, userAnswers, timeTaken = 0, fallback = false } = req.body;

    if (!topic || !questions || !userAnswers) {
      return res.status(400).json({
        success: false,
        message: 'Topic, questions, and user answers are required'
      });
    }

    if (questions.length !== userAnswers.length) {
      return res.status(400).json({
        success: false,
        message: 'Number of questions and answers must match'
      });
    }

    let score = 0;
    const questionsWithResults = questions.map((q, index) => {
      const userAnswer = userAnswers[index] || '';
      const isCorrect = q.correctAnswer === userAnswer;
      if (isCorrect) score++;

      return {
        question: q.question,
        options: q.options,
        correctAnswer: q.correctAnswer,
        userAnswer,
        isCorrect
      };
    });

    // Save quiz history
    const quizHistory = new QuizHistory({
      userId: req.user._id,
      topic,
      score,
      totalQuestions: questions.length,
      timeTaken,
      questions: questionsWithResults,
      // Add a flag to indicate if fallback questions were used
      generatedOffline: fallback || false
    });

    await quizHistory.save();

    res.json({
      success: true,
      message: 'Quiz submitted successfully',
      result: {
        quizId: quizHistory._id,
        score,
        totalQuestions: questions.length,
        percentage: quizHistory.percentage,
        timeTaken,
        topic,
        generatedOffline: fallback || false
      }
    });

  } catch (error) {
    console.error('Quiz submission error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to submit quiz'
    });
  }
});

module.exports = router;