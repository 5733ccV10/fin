package api

import (
	"mime"
	"net/http"

	"github.com/gin-gonic/gin"
)

const (
	Address           = "127.0.0.1:8080"
	uiOrigin          = "http://localhost:3000"
	environmentHeader = "X-Fin-Env"
	maxBody           = 1 << 20
)

var allowedHosts = map[string]bool{
	"127.0.0.1:8080": true,
	"localhost:8080": true,
}

func guard(environment string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !allowedHosts[c.Request.Host] {
			reject(c, http.StatusForbidden, "Unexpected host name.")
			return
		}

		origin := c.GetHeader("Origin")
		if origin != "" && origin != uiOrigin {
			reject(c, http.StatusForbidden, "Requests from this site aren't allowed.")
			return
		}

		c.Header("Vary", "Origin")
		c.Header("Cache-Control", "no-store")
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header(environmentHeader, environment)
		if origin == uiOrigin {
			c.Header("Access-Control-Allow-Origin", uiOrigin)
			c.Header("Access-Control-Expose-Headers", environmentHeader)
		}

		switch c.Request.Method {
		case http.MethodOptions:
			c.Header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE")
			c.Header("Access-Control-Allow-Headers", "Content-Type, "+environmentHeader)
			c.Header("Access-Control-Max-Age", "600")
			c.AbortWithStatus(http.StatusNoContent)
			return
		case http.MethodGet, http.MethodHead:
			c.Next()
			return
		}

		if origin == "" {
			reject(c, http.StatusForbidden, "Changes can only be made from the app.")
			return
		}
		if c.GetHeader(environmentHeader) != environment {
			reject(c, http.StatusConflict, "This page was loaded for a different database. Reload it.")
			return
		}
		if c.Request.Method != http.MethodDelete {
			mediaType, _, err := mime.ParseMediaType(c.GetHeader("Content-Type"))
			if err != nil || mediaType != "application/json" {
				reject(c, http.StatusUnsupportedMediaType, "The request must be JSON.")
				return
			}
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxBody)
		c.Next()
	}
}

func reject(c *gin.Context, status int, message string) {
	c.AbortWithStatusJSON(status, gin.H{"error": message})
}
