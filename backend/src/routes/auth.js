const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { PrismaClient } = require("@prisma/client");



const router = express.Router();
const prisma = new PrismaClient();

router.post("/signup", async (req, res) => {
    try {
        const { username , email, password } = req.body;


        if(!username || !email || !password) {
            return res.status(400).json({
                error: "Username, email, password are required"
            });
        }

        if(password.length< 6) {
            return res.status(400).json({
                error: "Password must be at least 6 characters long"
            })
        }

        const existingUser = await prisma.user.findFirst({
            where: {
                OR: [
                    { email : email },
                    { username : username }
                ]
            }
        });

        if(existingUser) {
            return res.status(400).json({
                error: existingUser.email == email ? 'Email already registered': "Username already taken"
            })
        }
        const saltRounds = 12;
        const hashedPassword  = await bcrypt.hash(password, saltRounds);

        const user = await prisma.user.create({
            data: {
                username,
                email,
                password: hashedPassword
            }
         });

        const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET || 'your-secret-key', {
            expiresIn: '7d'
        });

        res.status(201).json({
            message: "User created successfully",
            token,
            user: {
                id:user.id,
                username: user.username,
                email: user.email,
                createdAt: user.createdAt
            }
        });
    } catch (error) {
        console.error("Registration error:", error);
        res.status(500).json({ error: "Internal server error"});
    }
});


router.post("/login", async (req, res) => {
   try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ 
        error: 'Email and password are required' 
      });
    }

    const user = await prisma.user.findUnique({
        where: {
            email
        }
    });

    if(!user) {
        return res.status(400).json({
            error: "Invalid email or password"
        })
    } 

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if(!isPasswordValid) {
        return res.status(400).json({
            error: "Invalid email or password"
        });
    }

    const token = jwt.sign({ userId : user.id }, process.env.JWT_SECRET || 'your-secret-key', { expiresIn: '7d' });

    res.json({
        message: "Login successfull",
        token,
        user: {
            id: user.id,
            username: user.username,
            email: user.email
        }
    });

} catch (error) {
    console.error('Login error: ', error);
    res.status(500).json({ error: "Internal server error "});
}
});



router.post("/logout", (req, res) => {
    res.json({ message: "Logged out successfully"})
});


router.get("/me", async(req, res) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];

        if(!token) {
            return res.status(401).json({ error: "Access token required"});
        }

        const decoded = jwt.verify(token , process.env.JWT_SECRET || "your-secret-key");

        const user = await prisma.user.findUnique({
            where: { id: decoded.userId },
            select : {
                id: true,
                username: true,
                email: true,
                avatar: true,
                createdAt: true,
                updatedAt: true,                
            }
        });

        if(!user) {
            return res.status(404).json({
               error: "User not found"
            })
        } 
        res.json({ user });
    } catch(error) {
        console.error("Get user error", error);
        res.status(401).json({ error: "Invalid token"});
    }
});

module.exports = router;