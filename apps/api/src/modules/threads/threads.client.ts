import { Injectable, Logger } from '@nestjs/common'
import axios, { AxiosInstance } from 'axios'

export interface ThreadsMediaContainer {
  id: string
  status?: string
}

export interface PublishedPost {
  id: string
  permalink?: string
}

export interface ThreadsProfile {
  id: string
  username: string
  name: string
  threads_profile_picture_url?: string
}

export interface ThreadsInsights {
  data: Array<{
    name: string
    period?: string
    values?: Array<{ value: number; end_time?: string }>
    total_value?: { value: number }
    title?: string
    description?: string
  }>
}

export interface ThreadsPost {
  id: string
  text?: string
  media_type?: string
  media_url?: string
  permalink?: string
  timestamp?: string
  username?: string
}

export interface PublishingLimit {
  remaining: number
  resetTime: string
  total: number
}

export interface CreateContainerParams {
  mediaType: 'TEXT' | 'IMAGE' | 'VIDEO' | 'CAROUSEL'
  text?: string
  mediaUrl?: string
  altText?: string
  replyToId?: string
  topicTag?: string
  locationId?: string
  pollAttachment?: Record<string, any>
  textEntities?: Array<{ offset: number; length: number; entity_type: string }>
  /** IDs of child containers to include in a CAROUSEL (comma-separated by API) */
  children?: string[]
  /** GIF to attach to a text post (GIPHY is the only supported provider) */
  gifAttachment?: { gif_id: string; provider: string }
}

const THREADS_API_BASE = 'https://graph.threads.net/v1.0'

@Injectable()
export class ThreadsClient {
  private readonly logger = new Logger(ThreadsClient.name)
  private readonly client: AxiosInstance

  constructor() {
    this.client = axios.create({
      baseURL: THREADS_API_BASE,
      timeout: 15_000,
    })

    this.client.interceptors.response.use(
      (res) => res,
      (err) => {
        if (err.response?.data) {
          this.logger.error(`Threads API ${err.config?.url}: ${JSON.stringify(err.response.data)}`)
        }
        throw err
      },
    )
  }

  /**
   * Create a media container (unified options bag).
   * Supports TEXT, IMAGE, VIDEO, CAROUSEL with optional params:
   *   reply_to_id, topic_tag, location_id, poll_attachment, text_entities, children, gif_attachment
   */
  async createContainer(
    userId: string,
    accessToken: string,
    params: CreateContainerParams,
  ): Promise<ThreadsMediaContainer> {
    const queryParams: Record<string, string> = {
      media_type: params.mediaType,
      access_token: accessToken,
    }

    // Threads API: media_type=IMAGE → image_url; media_type=VIDEO → video_url (media_url bukan param valid)
    if (params.mediaUrl) {
      queryParams[params.mediaType === 'VIDEO' ? 'video_url' : 'image_url'] = params.mediaUrl
    }
    if (params.children && params.children.length > 0) {
      queryParams.children = params.children.join(',')
    }
    if (params.text) queryParams.text = params.text
    if (params.altText) queryParams.alt_text = params.altText
    if (params.replyToId) queryParams.reply_to_id = params.replyToId
    if (params.topicTag) queryParams.topic_tag = params.topicTag
    if (params.locationId) queryParams.location_id = params.locationId
    if (params.pollAttachment) queryParams.poll_attachment = JSON.stringify(params.pollAttachment)
    if (params.textEntities) queryParams.text_entities = JSON.stringify(params.textEntities)
    if (params.gifAttachment) queryParams.gif_attachment = JSON.stringify(params.gifAttachment)

    const response = await this.client.post(
      `/${userId}/threads`,
      null,
      { params: queryParams },
    )
    return response.data
  }

  async publishContainer(
    userId: string,
    accessToken: string,
    containerId: string,
  ): Promise<PublishedPost> {
    const response = await this.client.post(
      `/${userId}/threads_publish`,
      null,
      {
        params: {
          creation_id: containerId,
          access_token: accessToken,
        },
      },
    )
    return response.data
  }

  async getContainerStatus(
    containerId: string,
    accessToken: string,
  ): Promise<ThreadsMediaContainer> {
    const response = await this.client.get(`/${containerId}`, {
      params: {
        fields: 'id,status,error_message',
        access_token: accessToken,
      },
    })
    return response.data
  }

  /**
   * Get a single post by ID
   */
  async getPost(
    postId: string,
    accessToken: string,
  ): Promise<ThreadsPost> {
    const response = await this.client.get(`/${postId}`, {
      params: {
        fields: 'id,text,media_type,media_url,permalink,timestamp,username',
        access_token: accessToken,
      },
    })
    return response.data
  }

  /**
   * Search locations for location tagging
   */
  async searchLocation(
    accessToken: string,
    query: string,
  ): Promise<Array<{ id: string; name: string; address?: string; city?: string; country?: string }>> {
    const response = await this.client.get(
      '/location_search',
      {
        params: {
          q: query,
          access_token: accessToken,
        },
      },
    )
    return response.data.data || []
  }

  /**
   * List recent posts for a user
   */
  async listPosts(
    userId: string,
    accessToken: string,
    limit = 25,
    before?: string,
    since?: string,
    until?: string,
  ): Promise<{ data: ThreadsPost[]; paging?: { cursors?: { before?: string; after?: string }; next?: string } }> {
    const params: Record<string, any> = {
      fields: 'id,text,media_type,media_url,permalink,timestamp,username',
      access_token: accessToken,
    }
    if (limit) params.limit = limit
    if (before) params.before = before
    if (since) params.since = Math.floor(new Date(since).getTime() / 1000)
    if (until) params.until = Math.floor(new Date(until).getTime() / 1000)

    const response = await this.client.get(`/${userId}/threads`, { params })
    return response.data
  }

  /**
   * Delete a post
   */
  async deletePost(
    mediaId: string,
    accessToken: string,
  ): Promise<{ success: boolean }> {
    const response = await this.client.delete(`/${mediaId}`, {
      params: { access_token: accessToken },
    })
    return { success: true }
  }

  /**
   * Get insights for a post
   */
  async getPostInsights(
    mediaId: string,
    accessToken: string,
    metrics = 'views,likes,replies,reposts,quotes',
  ): Promise<ThreadsInsights> {
    const response = await this.client.get(`/${mediaId}/insights`, {
      params: {
        metric: metrics,
        access_token: accessToken,
      },
    })
    return response.data
  }

  /**
   * Get account-level insights (daily followers, impressions, etc.)
   */
  async getAccountInsights(
    userId: string,
    accessToken: string,
    metrics = 'followers_count,likes,replies,reposts,quotes,views',
    since?: string,
    until?: string,
  ): Promise<ThreadsInsights> {
    const params: Record<string, any> = {
      metric: metrics,
      access_token: accessToken,
    }
    if (since) params.since = Math.floor(new Date(since).getTime() / 1000)
    if (until) params.until = Math.floor(new Date(until).getTime() / 1000)

    const response = await this.client.get('/me/threads_insights', {
      params,
    })
    return response.data
  }

  /**
   * Get period engagement totals (likes/replies/reposts/quotes) for a date range.
   * Returns total_value from Meta API for clarity over raw getAccountInsights.
   */
  async getPublishingLimit(
    userId: string,
    accessToken: string,
  ): Promise<PublishingLimit> {
    try {
      const response = await this.client.get(
        `/${userId}/threads_publishing_limit`,
        {
          params: { access_token: accessToken, fields: 'remaining,reset_time,total_quota' },
        },
      )
      return response.data
    } catch {
      return { remaining: 10, resetTime: new Date(Date.now() + 3600000).toISOString(), total: 10 }
    }
  }

  /**
   * Get user profile
   */
  async getProfile(
    userId: string,
    accessToken: string,
  ): Promise<ThreadsProfile> {
    const response = await this.client.get(`/me`, {
      params: {
        fields: 'id,username,name,threads_profile_picture_url',
        access_token: accessToken,
      },
    })
    return response.data
  }
}
